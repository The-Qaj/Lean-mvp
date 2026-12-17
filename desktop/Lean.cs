using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("Lean")]
[assembly: System.Reflection.AssemblyProduct("Lean")]
[assembly: System.Reflection.AssemblyVersion("0.1.0.0")]

sealed class Lean : Form {
    const string Origin = "https://lean.localhost";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    readonly string data;
    readonly bool check;
    readonly WebView2 view = new WebView2();
    readonly Label status = new Label();
    Process service;
    string checkLogin;
    string logFile;
    readonly object logLock = new object();

    Lean(bool test) {
        check = test;
        data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                            "Lean", test ? "Check" : "Desktop");
        Directory.CreateDirectory(data);
        logFile = Path.Combine(data, "start.log");
        File.WriteAllText(logFile, "");
        Text = "Lean";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(380, 480);
        var area = Screen.PrimaryScreen.WorkingArea;
        ClientSize = new Size(Math.Min(1240, area.Width - 60), Math.Min(820, area.Height - 80));
        BackColor = Color.FromArgb(17,24,54);
        status.Dock = DockStyle.Fill;
        status.TextAlign = ContentAlignment.MiddleCenter;
        status.Font = new Font("Segoe UI", 18, FontStyle.Bold);
        status.ForeColor = Color.White;
        status.Text = "Lean   ·   Запуск…";
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Controls.Add(status);
        status.BringToFront();
        Shown += async delegate {
            try { await Start(); }
            catch(Exception e) { Fail(e); }
        };
    }

    void Log(string line) {
        lock(logLock) File.AppendAllText(logFile, line + Environment.NewLine);
    }
    void Fail(Exception e) {
        Log(e.ToString());
        Environment.ExitCode = 1;
        if (!check) MessageBox.Show("Не удалось запустить Lean. Подробности в " + logFile +
            "\n\n" + e.Message, "Lean", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close();
    }

    async Task<int> StartService() {
        var dir = Path.Combine(Root, "service");
        var info = new ProcessStartInfo(Path.Combine(dir,"python.exe"),
            "-I -B -X utf8 server.py" + (check ? " --check" : "")) {
            WorkingDirectory=dir, UseShellExecute=false, CreateNoWindow=true,
            RedirectStandardInput=true, RedirectStandardOutput=true, RedirectStandardError=true,
            StandardErrorEncoding=Encoding.UTF8, StandardOutputEncoding=Encoding.UTF8
        };
        var ready = new TaskCompletionSource<int>();
        service = new Process { StartInfo=info, EnableRaisingEvents=true };
        service.ErrorDataReceived += (s,e)=>{ if(e.Data!=null) Log(e.Data); };
        service.OutputDataReceived += (s,e)=>{
            if(check && e.Data!=null && e.Data.StartsWith("CHECK_LOGIN="))checkLogin=e.Data.Substring(12);
            int port;
            if(e.Data!=null && e.Data.StartsWith("LEAN_PORT=") &&
               int.TryParse(e.Data.Substring(10),out port)) ready.TrySetResult(port);
        };
        service.Exited += delegate { ready.TrySetException(new Exception("Локальный сервер остановился.")); };
        service.Start();
        service.BeginErrorReadLine();
        service.BeginOutputReadLine();
        if(await Task.WhenAny(ready.Task,Task.Delay(90000)) != ready.Task)
            throw new TimeoutException("Сервер не ответил вовремя.");
        return await ready.Task;
    }

    string Vault(string message) {
        string path = Path.Combine(data,"session.bin");
        if(message=="read") {
            if(!File.Exists(path)) return "";
            try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(
                File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser)); }
            catch(CryptographicException) {return "";}
        }
        if(!message.StartsWith("save:") || message.Length>2053) throw new InvalidDataException();
        if(message.Length==5) File.Delete(path);
        else File.WriteAllBytes(path,ProtectedData.Protect(Encoding.UTF8.GetBytes(message.Substring(5)),
            null,DataProtectionScope.CurrentUser));
        return "";
    }

    bool CheckFlag(string flag) {
        return check && Array.IndexOf(Environment.GetCommandLineArgs(),flag)>=0;
    }

    async Task Start() {
        if(check && !CheckFlag("--resume")) Vault("save:");
        var port = await StartService();
        var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"Profile"));
        await view.EnsureCoreWebView2Async(env);
        var core = view.CoreWebView2;
        core.Settings.AreDevToolsEnabled=false;
        core.Settings.AreDefaultContextMenusEnabled=false;
        core.Settings.IsStatusBarEnabled=false;
        core.Settings.IsPasswordAutosaveEnabled=false;
        core.Settings.IsGeneralAutofillEnabled=false;
        core.Settings.AreHostObjectsAllowed=false;
        core.SetVirtualHostNameToFolderMapping("lean.localhost",Path.Combine(Root,"client"),
                                             CoreWebView2HostResourceAccessKind.Deny);
        core.NavigationStarting += (s,e)=> { e.Cancel = e.Uri != Origin + "/index.html"; };
        core.NewWindowRequested += (s,e)=>{ e.Handled=true; };
        core.WebMessageReceived += (s,e)=>{
            if(e.Source!=Origin+"/index.html")return;
            try {core.PostWebMessageAsString("ok:"+Vault(e.TryGetWebMessageAsString()));}
            catch(Exception) {core.PostWebMessageAsString("error");}
        };
        await core.AddScriptToExecuteOnDocumentCreatedAsync(@"
          if(location.origin==='https://lean.localhost' && top===self){
            const bridge=window.chrome.webview, queue=[];
            bridge.addEventListener('message',e=>{
              const pending=queue.shift();
              if(!pending)return;
              if(e.data.startsWith('ok:'))pending.resolve(e.data.slice(3)||null);
              else pending.reject(new Error('Не удалось открыть хранилище Windows'));
            });
            function request(value){return new Promise((resolve,reject)=>{
              queue.push({resolve,reject});bridge.postMessage(value);
            });}
            window.lean=Object.freeze({api:'http://127.0.0.1:" + port + @"',
              read:()=>request('read'),save:token=>request('save:'+(token||''))});
          }");
        core.NavigationCompleted += async (s,e)=>{
            try {
                if(!e.IsSuccess)throw new Exception(e.WebErrorStatus.ToString());
                status.Hide();
                view.Focus();
                if(check)await Verify(core);
            } catch(Exception err) {Fail(err);}
        };
        core.Navigate(Origin+"/index.html");
    }

    async Task Verify(CoreWebView2 core) {
        // Use two independent processes to verify DPAPI and app startup.
        if(CheckFlag("--resume")) {
            await core.ExecuteScriptAsync(@"(async()=>{
              try {
                const wait=()=>new Promise(resolve=>setTimeout(resolve,120));
                const find=(role,label)=>[...document.querySelectorAll('[role='+role+']')]
                  .find(el=>el.textContent.trim()===label);
                for(let i=0;i<80&&!find('tab','Профиль');i++)await wait();
                if(!find('tab','Лента')||!await lean.read())throw Error('restore');
                find('tab','Профиль').click();
                for(let i=0;i<20&&!find('button','Выйти из аккаунта');i++)await wait();
                if(!document.body.innerText.includes('Настройки приложения'))throw Error('settings');
                find('button','Выйти из аккаунта').click();
                for(let i=0;i<20&&await lean.read();i++)await wait();
                if(await lean.read())throw Error('logout');
                window.checkLean='ok';
              } catch(e){window.checkLean=String(e)}
            })()");
        } else {
        await core.ExecuteScriptAsync(@"(async()=>{
          try{
            const res=await fetch(lean.api+'/health');
            if(!res.ok)throw Error('health '+res.status);
            const user=await fetch(lean.api+'/v2/auth/login',{method:'POST',
              headers:{'Content-Type':'application/json'},body:JSON.stringify({
                email:'selftest@example.com',password:'" + checkLogin + @"'})});
            if(!user.ok)throw Error('register '+user.status);
            const {token}=await user.json();
            await lean.save(token);if(await lean.read()!==token)throw Error('session');
            const headers={Authorization:'Bearer '+token};
            const me=await fetch(lean.api+'/v2/me',{headers});
            const feed=await fetch(lean.api+'/v2/posts',{headers});
            if(!me.ok||!feed.ok)throw Error('account');
            if(" + (CheckFlag("--remember") ? "true" : "false") + @"){
              window.checkLean='ok';return;
            }
            const logout=await fetch(lean.api+'/v2/auth/session',{method:'DELETE',headers});
            if(!logout.ok)throw Error('account');
            await lean.save(null);window.checkLean='ok';
          }catch(e){window.checkLean=String(e)}
        })()");
        }
        string result="";
        for(int step=0;step<60;step++){
            await Task.Delay(250);
            result=await core.ExecuteScriptAsync("String(window.checkLean)+'/'+document.querySelectorAll('input').length");
            if(result=="\"ok/2\"")break;
        }
        Log("Check: "+result);
        using(var file=File.Create(Path.Combine(data,"Lean.png")))
            await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
        if(result!="\"ok/2\"")Environment.ExitCode=2;
        Close();
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
        if(service!=null) {
            try {service.StandardInput.Close(); service.WaitForExit(8000);}
            catch(InvalidOperationException) {}
            service.Dispose();
        }
        base.OnFormClosed(e);
    }

    [STAThread] static void Main(string[] args) {
        bool test=Array.IndexOf(args,"--check")>=0;
        bool first;
        using(var single=new Mutex(true,test?"Local\\LeanCheck":"Local\\LeanDesktop",out first)){
            if(!first)return;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Lean(test));
        }
    }
}
