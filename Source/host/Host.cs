using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Map = System.Collections.Generic.Dictionary<string, object>;

[assembly: System.Reflection.AssemblyTitle("MeshDock")]
[assembly: System.Reflection.AssemblyProduct("MeshDock")]
[assembly: System.Reflection.AssemblyVersion("0.3.1.0")]

internal sealed partial class DockWindow : Form
{
    const string Origin = "https://meshdock.local/";
    static readonly string AppPath = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Root = Path.GetFullPath(Path.Combine(AppPath, ".."));
    static readonly string Temp = Path.Combine(Root, "Temp");
    readonly string Inbox;
    static readonly string Docs = Path.Combine(Root, "Documents");
    static readonly string Examples = Path.Combine(Root, "Examples");
    static readonly Encoding UTF8 = new UTF8Encoding(false);
    readonly string Reviews, Recents, startupPath;
    readonly bool qa, printReview;
    readonly string printAxis;
    readonly WebView2 browser = new WebView2();
    readonly Timer expiry = new Timer { Interval = 120000 };
    CoreWebView2 core;

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread] public static void Main(string[] args)
    {
        bool testing = args.Contains("--qa");
        try {
            Directory.CreateDirectory(Temp);
            Environment.SetEnvironmentVariable("TEMP", Temp);
            Environment.SetEnvironmentVariable("TMP", Temp);
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new DockWindow(args, testing));
        } catch (Exception ex) { ReportFailure(testing, ex); }
    }
    static JavaScriptSerializer Json() {
        return new JavaScriptSerializer { MaxJsonLength = 160 * 1024 * 1024, RecursionLimit = 96 };
    }
    static string Arg(Map m, string k) { object v; return m.TryGetValue(k, out v) ? Convert.ToString(v) : ""; }
    static void ReportFailure(bool testing, Exception ex) {
        if (testing) File.WriteAllText(Path.Combine(Temp, "qa.json"), Json().Serialize(new { fatal = ex.ToString() }), UTF8);
        else MessageBox.Show(ex.Message, "MeshDock", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
    DockWindow(string[] args, bool testing)
    {
        qa = testing;
        printReview = args.Contains("--print-review");
        printAxis = new[] {"X","Y","Z"}.FirstOrDefault(k => args.Contains("--print-up=" + k)) ?? "";
        Inbox = qa ? Path.Combine(Temp,"qa-inbox-"+Guid.NewGuid().ToString("N")) : Path.Combine(Root,"Projects","Inbox");
        Reviews = qa ? Path.Combine(Temp,"qa-reviews") : Path.Combine(Root,"Library","Reviews");
        Recents = qa ? Path.Combine(Temp,"qa-recent.json") : Path.Combine(Root,"Settings","recent.json");
        foreach (var path in new [] { Reviews, Path.GetDirectoryName(Recents), Inbox, Docs }) Directory.CreateDirectory(path);
        startupPath = args.FirstOrDefault(a => !a.StartsWith("--") && IsModel(a)) ?? "";
        if (startupPath != "") startupPath = Path.GetFullPath(startupPath);
        Text = "MeshDock   ·   0.3.1";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.None;
        var work = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1560,work.Width), Math.Min(970,work.Height));
        MinimumSize = new Size(Math.Min(1040,work.Width), Math.Min(690,work.Height));
        if (work.Width <= 1540 || work.Height <= 940) WindowState = FormWindowState.Maximized;
        BackColor = browser.DefaultBackgroundColor = Color.FromArgb(20,23,28);
        browser.Dock = DockStyle.Fill;
        Controls.Add(browser);
        Shown += Begin;
        FormClosed += (s,e) => { expiry.Dispose(); monitor.Dispose(); };
    }
    async void Begin(object sender, EventArgs args)
    {
        try {
            if (qa) {
                expiry.Tick += (s,e) => { expiry.Stop(); ReportFailure(true, new TimeoutException("QA timed out")); Close(); };
                expiry.Start();
            }
            var ui = Path.Combine(AppPath, "ui");
            if (!File.Exists(Path.Combine(ui,"index.html"))) throw new FileNotFoundException("缺少工作台界面文件 ui\\index.html，请重新构建。");
            var options = new CoreWebView2EnvironmentOptions();
            options.AdditionalBrowserArguments = "--disable-background-networking --disable-sync --disable-component-update --no-first-run --host-resolver-rules=\"MAP * ~NOTFOUND\"";
            var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(Root,"Cache",qa ? "WebView2-QA" : "WebView2"),options);
            await browser.EnsureCoreWebView2Async(env);
            core = browser.CoreWebView2;
            core.Settings.IsWebMessageEnabled = true;
            core.Settings.AreDevToolsEnabled = qa;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.SetVirtualHostNameToFolderMapping("meshdock.local", ui, CoreWebView2HostResourceAccessKind.DenyCors);
            core.NewWindowRequested += (s,e) => e.Handled = true;
            core.PermissionRequested += (s,e) => e.State = CoreWebView2PermissionState.Deny;
            core.DownloadStarting += (s,e) => e.Cancel = true;
            var address = Origin + "index.html" + (qa ? "?qa=1" : printReview ? "?print=1&up=" + printAxis : "");
            core.NavigationStarting += (s,e) => e.Cancel = e.Uri != address;
            core.FrameNavigationStarting += (s,e) => e.Cancel = true;
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s,e) => {
                string uri = e.Request.Uri;
                if (uri.StartsWith(Origin,StringComparison.Ordinal) || uri.StartsWith("data:",StringComparison.Ordinal) || uri.StartsWith("blob:" + Origin,StringComparison.Ordinal)) return;
                e.Response = env.CreateWebResourceResponse(null,403,"Local files only","");
            };
            core.WebMessageReceived += Message;
            if (qa) await core.AddScriptToExecuteOnDocumentCreatedAsync(
                @"addEventListener('error',e=>{if(e.message)chrome.webview.postMessage({op:'debug',text:e.message+' '+e.filename+':'+e.lineno+':'+e.colno})});addEventListener('unhandledrejection',e=>chrome.webview.postMessage({op:'debug',text:''+(e.reason?.stack||e.reason)}))");
            core.Navigate(address);
            WatchInbox();
        } catch (Exception ex) { ReportFailure(qa, ex); Close(); }
    }
    async void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!e.Source.StartsWith(Origin, StringComparison.Ordinal)) return;
        object id = null;
        try {
            var request = Json().Deserialize<Map>(e.WebMessageAsJson);
            if (request == null) return;
            request.TryGetValue("id", out id);
            string op = Arg(request,"op");
            if (op == "finish" && qa) {
                string report = Arg(request, "report");
                if (request.ContainsKey("report") && !(request["report"] is string)) report = Json().Serialize(request["report"]);
                File.WriteAllText(Path.Combine(Temp,"qa.json"), report, UTF8);
                expiry.Stop(); BeginInvoke((Action)Close); return;
            }
            if (op == "debug" && qa) {
                File.AppendAllText(Path.Combine(Temp,"qa-debug.log"), DateTime.Now + " " + Arg(request,"text") + Environment.NewLine, UTF8); return;
            }
            object data;
            if (op == "drop") {
                var file = e.AdditionalObjects.Count > 0 ? e.AdditionalObjects[0] as CoreWebView2File : null;
                if (file == null || !IsModel(file.Path)) throw new InvalidDataException("请拖入受支持的本地模型文件。");
                data = Approve(file.Path);
            } else data = await Dispatch(request,op);
            string response = await Task.Run(() => Json().Serialize(new { id, ok=true, data }));
            if (!IsDisposed) core.PostWebMessageAsJson(response);
        } catch (Exception err) {
            if (!IsDisposed) core.PostWebMessageAsJson(Json().Serialize(new { id, ok=false, error=err.Message }));
        }
    }

    async Task<object> Dispatch(Map r, string op)
    {
        string name = Arg(r,"name");
        switch (op) {
            case "init": return InitializeLibrary();
            case "open":
                using (var dlg = new OpenFileDialog {
                    Title="打开模型", Filter="三维模型|*.glb;*.gltf;*.obj;*.fbx;*.stl;*.ply;*.3mf;*.sculta",
                    CheckFileExists=true, RestoreDirectory=true, Multiselect=false, InitialDirectory=Path.Combine(Root,"Projects")
                }) return dlg.ShowDialog(this) == DialogResult.OK ? Approve(dlg.FileName) : "";
            case "load":
                string path = Arg(r,"path");
                if (!allowed.Contains(path) || !IsModel(path)) throw new InvalidDataException("请通过打开模型或拖放选择可用文件。");
                var result = await Task.Run(() => ReadModel(path));
                loadedHashes.Add((string)result["hash"]);
                if (!qa) {
                    recent.RemoveAll(p => p.Equals(path,StringComparison.OrdinalIgnoreCase));
                    recent.Insert(0,path);
                    WriteAtomic(Recents, UTF8.GetBytes(Json().Serialize(recent.Take(24).ToArray())));
                }
                return result;
            case "save":
                string hash = Arg(r,"hash");
                if (!loadedHashes.Contains(hash) || !Regex.IsMatch(hash,"^[0-9a-fA-F]{64}$") || !(r["notes"] is System.Collections.IList))
                    throw new InvalidDataException("请先载入对应模型后再保存批注。");
                byte[] notes = UTF8.GetBytes(Json().Serialize(r["notes"]));
                if (notes.Length > 8 * 1024 * 1024) throw new InvalidDataException("单模型的批注超过 8 MiB，请先导出备份。");
                WriteAtomic(Path.Combine(Reviews,hash+".json"),notes);
                return true;
            case "folder":
                string which = Arg(r,"which");
                var folder = which=="inbox" ? Inbox : which=="docs" ? Docs : which=="reviews" ? Reviews : "";
                if (folder=="" || qa) throw new InvalidOperationException("不可用目录。");
                Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe"),"\""+folder+"\""){UseShellExecute=false});
                return true;
            case "export":
                if (name=="" || name.Contains(":") || Path.GetFileName(name)!=name || !Regex.IsMatch(name,@"\.(png|svg|json|glb)$",RegexOptions.IgnoreCase))
                    throw new InvalidDataException("只能导出 PNG、SVG、JSON 或 GLB。");
                string ext = Path.GetExtension(name).ToLowerInvariant();
                if (qa) {
                    if (!Regex.IsMatch(name,@"^(qa\.(svg|json|glb|png)|print\.json)$")) throw new InvalidDataException();
                    var qaFolder=Path.Combine(Temp,"qa-export"); Directory.CreateDirectory(qaFolder);
                    var destination=Path.Combine(qaFolder,name);
                    WriteAtomic(destination,Convert.FromBase64String(Arg(r,"base64")));
                    return destination;
                }
                var output = Path.Combine(Root,"Projects","Exports");
                Directory.CreateDirectory(output);
                using (var dlg = new SaveFileDialog {
                    FileName=name, Title="导出副本", OverwritePrompt=true, RestoreDirectory=true, InitialDirectory=output,
                    Filter=ext.Substring(1).ToUpperInvariant()+"|*"+ext, AddExtension=true,DefaultExt=ext.Substring(1)
                }) {
                    if (dlg.ShowDialog(this) != DialogResult.OK) return "";
                    var file = Path.GetFullPath(dlg.FileName);
                    if (!LocalPath(file) || allowed.Contains(file) ||
                        !Path.GetExtension(file).Equals(ext,StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("请选择其他本地文件名和匹配的后缀，不覆盖已打开的原件。");
                    var content = Arg(r,"base64");
                    if (content.StartsWith("data:")) content = content.Substring(content.IndexOf(',')+1);
                    await Task.Run(() => WriteAtomic(file, Convert.FromBase64String(content)));
                    return file;
                }
            case "qaInbox":
                if (!qa) throw new InvalidOperationException();
                var model = Path.Combine(Inbox, "流程 预览 v01.glb");
                File.Copy(Path.Combine(Examples,"DockKit.glb"),model,false);
                return model;
            case "capture":
                if (!qa || !Regex.IsMatch(name,@"^[a-zA-Z0-9_.-]+\.png$")) throw new InvalidOperationException("预览不可用。");
                using(var stream = File.Create(Path.Combine(Temp,name))) {
                    await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
                }
                return true;
            default: throw new ArgumentException("未知操作。");
        }
    }

    static void WriteAtomic(string destination, byte[] data) {
        string scratch = destination+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            File.WriteAllBytes(scratch,data);
            if (File.Exists(destination)) File.Replace(scratch,destination,null);
            else File.Move(scratch,destination);
        } finally { if (File.Exists(scratch)) File.Delete(scratch); }
    }
}
