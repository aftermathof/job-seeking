using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

// Installed alongside the Pake executable in workspace/desktop.
internal static class OfferLauncher {
    static bool Ready() {
        // A refused connection on Windows can outlast HttpWebRequest.Timeout.
        var listeners = System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners();
        if (!Array.Exists(listeners, ep => ep.Port == 5173 &&
            (ep.Address.Equals(IPAddress.Loopback) || ep.Address.Equals(IPAddress.Any)))) return false;
        var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:5173/");
        req.Proxy = null;
        req.AllowAutoRedirect = false;
        req.Timeout = req.ReadWriteTimeout = 1500;
        try {
            using (var res = req.GetResponse())
            using (var reader = new StreamReader(res.GetResponseStream())) {
                var html = reader.ReadToEnd();
                if (html.Contains("Offer来") && html.Contains("/offer.png")) return true;
            }
        } catch (WebException e) {
            if (e.Status == WebExceptionStatus.ConnectFailure) return false;
            throw;
        }
        throw new Exception("端口 5173 已由其他网页占用，请先关闭对应服务。");
    }

    [STAThread]
    static void Main() {
        try {
            var here = AppDomain.CurrentDomain.BaseDirectory;
            var root = Path.GetFullPath(Path.Combine(here, @"..\.."));
            var app = Path.Combine(here, "Offer来.exe");
            if (!File.Exists(app)) throw new Exception("找不到 Offer来.exe，请检查桌面封装目录。");
            using (var gate = new Mutex(false, @"Local\OfferLaiStart")) {
                try { if (!gate.WaitOne(25000)) throw new Exception("启动超时，请稍后重试。"); }
                catch (AbandonedMutexException) { }
                try {
                    if (!Ready()) {
                        var node = File.ReadAllText(Path.Combine(here, "node-path.txt")).Trim();
                        if (!File.Exists(node)) throw new Exception("找不到 Node.js，请检查 node-path.txt。");
                        using (var server = Process.Start(new ProcessStartInfo(node, "apps/server/src/index.ts") {
                            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true
                        })) {
                            for (int i = 0; !Ready(); i++) {
                                if (server.HasExited || i >= 100)
                                    throw new Exception("本地服务启动失败，请在工作台目录执行 npm start 查看原因。");
                                Thread.Sleep(150);
                            }
                        }
                    }
                    Process.Start(new ProcessStartInfo(app) { WorkingDirectory = here, UseShellExecute = false });
                } finally { gate.ReleaseMutex(); }
            }
        } catch (Exception e) {
            MessageBox.Show(e.Message, "Offer来", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
