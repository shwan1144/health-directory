using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Uninstall Contract Manager LAN Server")]
[assembly: AssemblyProduct("Contract Manager LAN Server")]
[assembly: AssemblyVersion("1.0.0.0")]

namespace ContractManagerLan
{
    static class UninstallProgram
    {
        [STAThread]
        static int Main(string[] args)
        {
            string installDir = Path.GetDirectoryName(Application.ExecutablePath);
            ServerConfig cfg = ServerConfig.Load(installDir);
            bool ku = cfg.IsKurdish;

            bool silent = false;
            bool purgeData = false;
            foreach (string a in args)
            {
                if (string.Equals(a, "/S", StringComparison.OrdinalIgnoreCase)) silent = true;
                if (string.Equals(a, "/PURGE", StringComparison.OrdinalIgnoreCase)) purgeData = true;
            }

            if (!silent)
            {
                var confirm = MessageBox.Show(
                    ku ? "دەتەوێت سێرڤەری تۆڕی گرێبەستەکان لەسەر ئەم کۆمپیوتەرە بسڕیتەوە؟"
                       : "Remove Contract Manager LAN Server from this computer?",
                    ku ? "سڕینەوەی سێرڤەر" : "Uninstall Contract Manager LAN Server",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (confirm != DialogResult.Yes) return 0;

                var dataAsk = MessageBox.Show(
                    ku ? "دەتەوێت داتابەیس (PostgreSQL) و هەموو فایلە پاشەکەوتکراوەکانیش بسڕیتەوە؟\r\n\r\n'No' هەڵبژێرە بۆ پاراستنی فۆڵدەری data."
                       : "Do you also want to delete the saved database (PostgreSQL data) and uploaded templates/archive?\r\n\r\nChoose 'No' to keep your data folder safe.",
                    ku ? "سڕینەوەی داتا؟" : "Delete Saved Data?",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
                purgeData = (dataAsk == DialogResult.Yes);
            }

            try
            {
                // Stop Control Panel, Node, and Portable PostgreSQL
                foreach (var p in Process.GetProcessesByName("ContractManagerServerControl"))
                {
                    try { if (!p.HasExited) { p.Kill(); p.WaitForExit(3000); } } catch { }
                }

                var runtime = new ServerRuntime(installDir);
                runtime.StopAll(cfg);

                // Remove Windows Startup Task & Firewall rules
                NetworkDiagnostics.SetAutoStart(installDir, false);
                NetworkDiagnostics.RemoveFirewallRules();

                // Remove shortcuts
                string desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory), AppConstants.ProductNameEn + ".lnk");
                if (File.Exists(desk)) File.Delete(desk);
                string sm = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms), AppConstants.ProductNameEn + ".lnk");
                if (File.Exists(sm)) File.Delete(sm);

                // Remove Uninstall registry entry
                Registry.LocalMachine.DeleteSubKeyTree(AppConstants.UninstallRegKey, false);

                // Remove app & runtime directories
                foreach (string sub in new[] { "app", "runtime" })
                {
                    string p = Path.Combine(installDir, sub);
                    if (Directory.Exists(p))
                    {
                        try { Directory.Delete(p, true); } catch { }
                    }
                }

                // Remove top-level files except Uninstall.exe
                foreach (string f in Directory.GetFiles(installDir))
                {
                    if (string.Equals(Path.GetFileName(f), AppConstants.UninstallExeName, StringComparison.OrdinalIgnoreCase))
                        continue;
                    if (!purgeData && string.Equals(Path.GetFileName(f), "server.conf", StringComparison.OrdinalIgnoreCase))
                        continue;
                    try { File.Delete(f); } catch { }
                }

                if (purgeData)
                {
                    string dataDir = Path.Combine(installDir, "data");
                    if (Directory.Exists(dataDir))
                    {
                        try { Directory.Delete(dataDir, true); } catch { }
                    }
                }

                // Self-delete Uninstall.exe after exit
                string selfExe = Application.ExecutablePath;
                string cleanupCmd = purgeData
                    ? string.Format("/c ping 127.0.0.1 -n 3 > nul & del /f /q \"{0}\" & rmdir /s /q \"{1}\"", selfExe, installDir)
                    : string.Format("/c ping 127.0.0.1 -n 3 > nul & del /f /q \"{0}\"", selfExe);
                var psi = new ProcessStartInfo("cmd.exe", cleanupCmd);
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);

                if (!silent)
                {
                    MessageBox.Show(
                        ku ? "سێرڤەر بە سەرکەوتوویی سڕایەوە." : "Contract Manager LAN Server was uninstalled successfully.",
                        ku ? "تەواو بوو" : "Uninstall Complete",
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                return 0;
            }
            catch (Exception ex)
            {
                if (!silent)
                {
                    MessageBox.Show("Uninstall failed: " + ex.Message, "Uninstall Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return 1;
            }
        }
    }
}
