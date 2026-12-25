using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Map = System.Collections.Generic.Dictionary<string, object>;

internal sealed partial class DockWindow
{
    const int ByteLimit = 96 * 1024 * 1024;
    static readonly StringComparer IgnoreCase = StringComparer.OrdinalIgnoreCase;
    static readonly DateTime epoch = new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc);
    readonly HashSet<string> allowed = new HashSet<string>(IgnoreCase);
    readonly HashSet<string> loadedHashes = new HashSet<string>();
    readonly List<string> recent = new List<string>();
    readonly Timer monitor = new Timer { Interval=800 };
    readonly Dictionary<string,string> previous = new Dictionary<string,string>(IgnoreCase);
    readonly Dictionary<string,string> pending = new Dictionary<string,string>(IgnoreCase);

    static bool LocalPath(string file) {
        if (String.IsNullOrEmpty(file) || !Regex.IsMatch(file,@"^[a-zA-Z]:[\\/]") ||
            file.IndexOf(':',2)>=0 || file.IndexOf('"')>=0) return false;
        var type = new DriveInfo(Path.GetPathRoot(file)).DriveType;
        return type == DriveType.Fixed || type == DriveType.Removable;
    }
    static bool IsModel(string file) {
        try {
            return Regex.IsMatch(file,@"\.(glb|gltf|fbx|obj|ply|stl|3mf|sculta)$",RegexOptions.IgnoreCase)
                   && LocalPath(Path.GetFullPath(file)) && File.Exists(file)
                   && (File.GetAttributes(file) & FileAttributes.ReparsePoint)==0;
        } catch { return false; }
    }
    string Approve(string path) {
        if (!IsModel(path)) throw new FileNotFoundException("只接受支持格式的本地模型。");
        var absolute = Path.GetFullPath(path);
        allowed.Add(absolute);
        return absolute;
    }
    static string[] Discover(string where) {
        try {
            if (!Directory.Exists(where) || (File.GetAttributes(where) & FileAttributes.ReparsePoint) != 0) return new string[0];
            return Directory.GetFiles(where).Where(IsModel).OrderByDescending(File.GetLastWriteTimeUtc).ToArray();
        } catch (IOException) { return new string[0]; }
    }
    object InitializeLibrary()
    {
        if (!qa && File.Exists(Recents) && new FileInfo(Recents).Length < 128*1024) {
            try {
                recent.Clear();
                recent.AddRange(Json().Deserialize<string[]>(File.ReadAllText(Recents,UTF8)).Where(IsModel).Take(24));
            } catch (ArgumentException) {} catch (InvalidOperationException) {}
        }
        string last = startupPath != "" ? startupPath : recent.FirstOrDefault() ?? "";
        var rows = new List<object>();
        foreach (string p in new[]{last}.Concat(recent).Concat(Discover(Inbox)).Concat(Discover(Examples)).Concat(qa ? Discover(Path.Combine(Temp,"qa-models")) : new string[0]).Distinct(IgnoreCase)) {
            if (!IsModel(p)) continue;
            try {
                var f = new FileInfo(Approve(p));
                rows.Add(new { path=f.FullName, name=f.Name, size=f.Length, modified=(long)(f.LastWriteTimeUtc-epoch).TotalMilliseconds });
            } catch (IOException) {}
        }
        return new {files=rows,last};
    }
    void WatchInbox() {
        PollInbox(true);
        monitor.Tick += (s,e) => PollInbox(false);
        monitor.Start();
    }
    void PollInbox(bool baseline) {
        try {
            string[] current = Discover(Inbox);
            foreach (var removed in previous.Keys.Union(pending.Keys,IgnoreCase).Except(current,IgnoreCase).ToArray()) {
                previous.Remove(removed); pending.Remove(removed);
            }
            foreach(string p in current.Reverse()) {
                var f = new FileInfo(p);
                string v = f.LastWriteTimeUtc.Ticks+"/"+f.Length;
                if (f.Length==0 || f.Length>ByteLimit) continue;
                if (baseline) { previous[p] = v; continue; }
                string old;
                if (previous.TryGetValue(p,out old) && old==v) continue;
                if (!pending.TryGetValue(p,out old) || old!=v) { pending[p]=v; continue; }
                try { using(File.Open(p, FileMode.Open, FileAccess.Read, FileShare.Read)) {} }
                catch (IOException) { continue; }
                core.PostWebMessageAsJson(Json().Serialize(new { @event="incoming", path=Approve(p) }));
                pending.Remove(p); previous[p]=v;
            }
        } catch(IOException) {} catch(UnauthorizedAccessException) {}
    }
    static string Digest(byte[] bytes) {
        using(var hash = SHA256.Create()) return BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
    }
    static byte[] ReadLimited(string path,int limit) {
        using(var input = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)) {
            if (input.Length>limit) throw new InvalidDataException("模型与外部资源合计上限 96 MiB，Sculta 源文件上限 2 MiB。");
            if (input.Length==0) throw new InvalidDataException("文件为空。");
            var data = new byte[(int)input.Length];
            int offset=0;
            while(offset<data.Length) {
                int read = input.Read(data,offset,data.Length-offset);
                if (read<=0) throw new EndOfStreamException();
                offset += read;
            }
            return data;
        }
    }
    static string[] NamedAssets(string ext,string path,byte[] content) {
        var names = new HashSet<string>(IgnoreCase);
        if (ext==".gltf") {
            var doc = Json().Deserialize<Map>(UTF8.GetString(content).TrimStart('\uFEFF'));
            foreach (string key in new[]{"buffers","images"}) {
                object rows;
                if (!doc.TryGetValue(key,out rows)) continue;
                foreach (var item in (System.Collections.IEnumerable)rows) {
                    var record = item as Map;
                    if (record==null) continue;
                    string u = Arg(record,"uri");
                    if (String.IsNullOrEmpty(u) || u.StartsWith("data:",StringComparison.OrdinalIgnoreCase)) continue;
                    string n = Uri.UnescapeDataString(u);
                    if (n.StartsWith("./")) n=n.Substring(2);
                    if (n.Length==0 || n!=Path.GetFileName(n) || n.IndexOfAny(Path.GetInvalidFileNameChars())>=0 ||
                        !Regex.IsMatch(n,@"\.(bin|png|jpe?g|webp|ktx2)$",RegexOptions.IgnoreCase))
                        throw new InvalidDataException("glTF 只允许同目录的本地 BIN 和纹理文件。可以改用嵌入资源的 GLB。");
                    names.Add(n);
                }
            }
        } else if (ext==".obj") {
            string mtl=Path.ChangeExtension(path,".mtl");
            if (File.Exists(mtl)) names.Add(Path.GetFileName(mtl));
        }
        if (names.Count>256) throw new InvalidDataException("模型附属文件过多，请合并为 GLB。");
        return names.ToArray();
    }

    byte[] CompileModel(byte[] source) {
        string tool=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),@"AppData\Local\sculta\bin\sculta.exe");
        if(!File.Exists(tool)) throw new FileNotFoundException("本机没有找到 Sculta，请导出 GLB 再打开。");
        var dir=Path.Combine(Temp,"sculta-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        var input=Path.Combine(dir,"input.sculta");
        var output=Path.Combine(dir,"model.glb");
        try {
            File.WriteAllBytes(input,source);
            var info=new ProcessStartInfo(tool,"eval --strict --no-fs --scene --out model.glb input.sculta"){
                UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=dir,RedirectStandardError=true,RedirectStandardOutput=true
            };
            using(var proc=Process.Start(info)){
                var error=proc.StandardError.ReadToEndAsync();
                proc.BeginOutputReadLine();
                if(!proc.WaitForExit(40000)){proc.Kill();throw new Exception("Sculta 转换超过 40 秒。");}
                var msg=error.Result;
                if(proc.ExitCode!=0 || !File.Exists(output))throw new InvalidDataException("Sculta 无法转换为独立模型。"+msg.Substring(0,Math.Min(msg.Length,320)));
                return ReadLimited(output,ByteLimit);
            }
        } finally {
            try{File.Delete(input);File.Delete(output);Directory.Delete(dir);}catch(IOException){}
        }
    }
    Map ReadModel(string path) {
        var ext=Path.GetExtension(path).ToLowerInvariant();
        var raw=ReadLimited(path,ext==".sculta"?2*1024*1024:ByteLimit);
        string hash=Digest(raw);
        var names=NamedAssets(ext,path,raw);
        int left=ByteLimit-raw.Length;
        var extras=new List<object>();
        foreach(var n in names.OrderBy(s=>s,StringComparer.Ordinal)){
            var p=Path.Combine(Path.GetDirectoryName(path),n);
            if(!File.Exists(p)||(File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new FileNotFoundException("找不到同目录资源 "+n);
            var bytes=ReadLimited(p,left);
            left-=bytes.Length;
            extras.Add(new {name=n,base64=Convert.ToBase64String(bytes)});
            hash=Digest(UTF8.GetBytes(hash+"|"+n+"|"+Digest(bytes)));
        }
        if(ext==".sculta")raw=CompileModel(raw);
        string file=Path.Combine(Reviews,hash+".json");
        var notes=File.Exists(file)?Json().Deserialize<object[]>(UTF8.GetString(ReadLimited(file,8*1024*1024))):new object[0];
        string unit=ext==".glb"||ext==".gltf"||ext==".sculta"?"m":ext==".3mf"?"mm":"";
        return new Map{{"name",Path.GetFileName(path)},{"path",path},{"base64",Convert.ToBase64String(raw)},{"extras",extras},{"hash",hash},{"unit",unit},{"notes",notes}};
    }
}
