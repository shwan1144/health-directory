using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace ContractManagerLan
{
    public static class AppConstants
    {
        public const string ProductNameEn = "Contract Manager LAN Server";
        public const string ProductNameCkb = "سێرڤەری تۆڕی بەڕێوەبردنی گرێبەستەکان";
        public const string TaskName = "ContractManagerLANServer";
        public const string UninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\ContractManagerLANServer";
        public const string FirewallRulePrefix = "Contract Manager LAN Server";
        public const string ControlExeName = "ContractManagerServerControl.exe";
        public const string UninstallExeName = "Uninstall.exe";
    }

    public class ServerConfig
    {
        public string Language = "en"; // "en" or "ckb"
        public int Port = 8000;
        public string DbMode = "portable"; // "portable" or "external"
        public string PgHost = "127.0.0.1";
        public int PgPort = 5433;
        public string PgDb = "contracts";
        public string PgUser = "contracts_user";
        public string PgPassword = "";
        public string JwtSecret = "";
        public bool AutoStart = true;
        public bool MinimizeToTray = true;

        public bool IsKurdish { get { return string.Equals(Language, "ckb", StringComparison.OrdinalIgnoreCase); } }
        public bool IsPortableDb { get { return !string.Equals(DbMode, "external", StringComparison.OrdinalIgnoreCase); } }

        public string BuildDatabaseUrl()
        {
            string encodedPwd = Uri.EscapeDataString(PgPassword ?? "");
            string host = IsPortableDb ? "127.0.0.1" : (string.IsNullOrWhiteSpace(PgHost) ? "127.0.0.1" : PgHost.Trim());
            return string.Format("postgres://{0}:{1}@{2}:{3}/{4}", PgUser, encodedPwd, host, PgPort, PgDb);
        }

        public static string GenerateRandomHex(int byteLen)
        {
            byte[] buf = new byte[byteLen];
            using (var rng = RandomNumberGenerator.Create())
            {
                rng.GetBytes(buf);
            }
            var sb = new StringBuilder(byteLen * 2);
            for (int i = 0; i < buf.Length; i++) sb.Append(buf[i].ToString("x2"));
            return sb.ToString();
        }

        public void EnsureSecrets()
        {
            if (string.IsNullOrWhiteSpace(PgPassword)) PgPassword = GenerateRandomHex(16);
            if (string.IsNullOrWhiteSpace(JwtSecret)) JwtSecret = GenerateRandomHex(32);
        }

        public static ServerConfig Load(string installDir)
        {
            var cfg = new ServerConfig();
            string path = Path.Combine(installDir, "server.conf");
            if (File.Exists(path))
            {
                foreach (string raw in File.ReadAllLines(path, Encoding.UTF8))
                {
                    string line = raw.Trim();
                    if (line.Length == 0 || line.StartsWith("#")) continue;
                    int eq = line.IndexOf('=');
                    if (eq <= 0) continue;
                    string k = line.Substring(0, eq).Trim().ToUpperInvariant();
                    string v = line.Substring(eq + 1).Trim();
                    int n;
                    switch (k)
                    {
                        case "LANG": cfg.Language = v; break;
                        case "PORT": if (int.TryParse(v, out n) && n > 0 && n <= 65535) cfg.Port = n; break;
                        case "DB_MODE": cfg.DbMode = v.ToLowerInvariant(); break;
                        case "PG_HOST": cfg.PgHost = v; break;
                        case "PG_PORT": if (int.TryParse(v, out n) && n > 0 && n <= 65535) cfg.PgPort = n; break;
                        case "PG_DB": cfg.PgDb = v; break;
                        case "PG_USER": cfg.PgUser = v; break;
                        case "PG_PASSWORD": cfg.PgPassword = v; break;
                        case "JWT_SECRET": cfg.JwtSecret = v; break;
                        case "AUTO_START": cfg.AutoStart = !string.Equals(v, "false", StringComparison.OrdinalIgnoreCase); break;
                        case "MINIMIZE_TO_TRAY": cfg.MinimizeToTray = !string.Equals(v, "false", StringComparison.OrdinalIgnoreCase); break;
                    }
                }
            }
            cfg.EnsureSecrets();
            return cfg;
        }

        public void Save(string installDir)
        {
            EnsureSecrets();
            string confPath = Path.Combine(installDir, "server.conf");
            var lines = new List<string>();
            lines.Add("# Contract Manager LAN Server Configuration");
            lines.Add("LANG=" + Language);
            lines.Add("PORT=" + Port);
            lines.Add("DB_MODE=" + DbMode);
            lines.Add("PG_HOST=" + (IsPortableDb ? "127.0.0.1" : PgHost));
            lines.Add("PG_PORT=" + PgPort);
            lines.Add("PG_DB=" + PgDb);
            lines.Add("PG_USER=" + PgUser);
            lines.Add("PG_PASSWORD=" + PgPassword);
            lines.Add("JWT_SECRET=" + JwtSecret);
            lines.Add("AUTO_START=" + (AutoStart ? "true" : "false"));
            lines.Add("MINIMIZE_TO_TRAY=" + (MinimizeToTray ? "true" : "false"));
            File.WriteAllLines(confPath, lines.ToArray(), new UTF8Encoding(false));

            SyncBackendEnv(installDir);
        }

        public void SyncBackendEnv(string installDir)
        {
            string backendDir = Path.Combine(installDir, "app", "backend");
            if (!Directory.Exists(backendDir)) return;

            string appDataDir = Path.Combine(installDir, "data", "app");
            string frontendDist = Path.Combine(installDir, "app", "frontend", "dist");
            string portSuffix = Port == 80 ? "" : (":" + Port);

            var origins = new List<string>();
            origins.Add("http://localhost" + portSuffix);
            foreach (var nic in NetworkDiagnostics.GetLanAdapters())
            {
                origins.Add("http://" + nic.IpAddress + portSuffix);
            }

            var envLines = new List<string>();
            envLines.Add("# Auto-managed by Contract Manager LAN Server");
            envLines.Add("HOST=0.0.0.0");
            envLines.Add("PORT=" + Port);
            envLines.Add("DATA_DIR=" + appDataDir);
            envLines.Add("FRONTEND_DIST_DIR=" + frontendDist);
            envLines.Add("DATABASE_URL=" + BuildDatabaseUrl());
            envLines.Add("JWT_SECRET=" + JwtSecret);
            envLines.Add("COOKIE_SECURE=false");
            envLines.Add("CORS_ORIGIN=" + string.Join(",", origins.ToArray()));

            string envPath = Path.Combine(backendDir, ".env");
            File.WriteAllLines(envPath, envLines.ToArray(), new UTF8Encoding(false));
        }
    }

    public class ProcessResult
    {
        public int ExitCode;
        public string StdOut = "";
        public string StdErr = "";
        public string Combined
        {
            get
            {
                if (string.IsNullOrEmpty(StdErr)) return StdOut ?? "";
                if (string.IsNullOrEmpty(StdOut)) return StdErr ?? "";
                return StdOut + "\r\n" + StdErr;
            }
        }
    }

    public static class ProcessHelper
    {
        public static ProcessResult Run(string fileName, string arguments, string workingDir, int timeoutMs, Dictionary<string, string> envVars)
        {
            var res = new ProcessResult();
            var psi = new ProcessStartInfo();
            psi.FileName = fileName;
            psi.Arguments = arguments ?? "";
            if (!string.IsNullOrEmpty(workingDir) && Directory.Exists(workingDir))
                psi.WorkingDirectory = workingDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;

            if (envVars != null)
            {
                foreach (var kv in envVars)
                {
                    psi.EnvironmentVariables[kv.Key] = kv.Value;
                }
            }

            using (var p = new Process())
            {
                p.StartInfo = psi;
                var outSb = new StringBuilder();
                var errSb = new StringBuilder();
                p.OutputDataReceived += delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data != null) outSb.AppendLine(e.Data);
                };
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data != null) errSb.AppendLine(e.Data);
                };
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                if (!p.WaitForExit(timeoutMs))
                {
                    try { p.Kill(); } catch { }
                    res.ExitCode = -1;
                    res.StdOut = outSb.ToString().Trim();
                    res.StdErr = "Process timed out after " + (timeoutMs / 1000) + "s. " + errSb.ToString().Trim();
                    return res;
                }
                p.WaitForExit();
                res.ExitCode = p.ExitCode;
                res.StdOut = outSb.ToString().Trim();
                res.StdErr = errSb.ToString().Trim();
                return res;
            }
        }

        public static int RunNoRedirect(string fileName, string arguments, string workingDir, int timeoutMs)
        {
            var psi = new ProcessStartInfo();
            psi.FileName = fileName;
            psi.Arguments = arguments ?? "";
            if (!string.IsNullOrEmpty(workingDir) && Directory.Exists(workingDir))
                psi.WorkingDirectory = workingDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;

            using (var p = Process.Start(psi))
            {
                if (p == null) return -1;
                if (!p.WaitForExit(timeoutMs))
                {
                    try { p.Kill(); } catch { }
                    return -1;
                }
                return p.ExitCode;
            }
        }

        public static ProcessResult RunPowerShell(string script, int timeoutMs)
        {
            string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
            return Run("powershell.exe", "-NoProfile -ExecutionPolicy Bypass -EncodedCommand " + encoded, null, timeoutMs, null);
        }
    }

    public class LanAdapterInfo
    {
        public string Name = "";
        public string Type = "";
        public string IpAddress = "";
        public bool IsDhcp = true;
        public bool IsEthernet { get { return string.Equals(Type, "Ethernet", StringComparison.OrdinalIgnoreCase); } }
    }

    public class SystemHealthInfo
    {
        public List<LanAdapterInfo> Adapters = new List<LanAdapterInfo>();
        public bool FirewallOpen = false;
        public string NetworkCategory = "Unknown"; // Private, DomainAuthenticated, Public, Unknown
        public int SleepMinutesAc = -1; // 0 = Never, >0 = minutes, -1 = unknown
        public bool AutoStartEnabled = false;
    }

    public static class NetworkDiagnostics
    {
        public static List<LanAdapterInfo> GetLanAdapters()
        {
            var list = new List<LanAdapterInfo>();
            try
            {
                foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback ||
                        ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;

                    string desc = (ni.Description ?? "").ToLowerInvariant();
                    string name = (ni.Name ?? "").ToLowerInvariant();
                    if (desc.Contains("virtual") || desc.Contains("vmware") || desc.Contains("vbox") ||
                        desc.Contains("hyper-v") || desc.Contains("tailscale") || desc.Contains("wsl") ||
                        name.Contains("vethernet"))
                        continue;

                    IPInterfaceProperties props = ni.GetIPProperties();
                    bool isDhcp = true;
                    try
                    {
                        IPv4InterfaceProperties v4 = props.GetIPv4Properties();
                        if (v4 != null) isDhcp = v4.IsDhcpEnabled;
                    }
                    catch { }

                    foreach (UnicastIPAddressInformation ua in props.UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        string ip = ua.Address.ToString();
                        if (ip.StartsWith("127.") || ip.StartsWith("169.254.")) continue;

                        var info = new LanAdapterInfo();
                        info.Name = ni.Name;
                        info.Type = ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? "Wi-Fi" : "Ethernet";
                        info.IpAddress = ip;
                        info.IsDhcp = isDhcp;
                        list.Add(info);
                    }
                }
            }
            catch { }

            // Sort Ethernet first, then 192.168/10.x private ranges
            list.Sort(delegate(LanAdapterInfo a, LanAdapterInfo b)
            {
                if (a.IsEthernet != b.IsEthernet) return a.IsEthernet ? -1 : 1;
                return string.Compare(a.IpAddress, b.IpAddress, StringComparison.Ordinal);
            });
            return list;
        }

        public static string GetPrimaryUrl(int port, List<LanAdapterInfo> adapters)
        {
            string suffix = port == 80 ? "" : (":" + port);
            if (adapters != null && adapters.Count > 0)
            {
                return "http://" + adapters[0].IpAddress + suffix;
            }
            return "http://localhost" + suffix;
        }

        public static SystemHealthInfo CheckSystemHealth(int port)
        {
            var info = new SystemHealthInfo();
            info.Adapters = GetLanAdapters();

            string ruleName = AppConstants.FirewallRulePrefix + " (TCP " + port + ")";
            string ps =
                "$fw = Get-NetFirewallRule -DisplayName '" + ruleName.Replace("'", "''") + "' -ErrorAction SilentlyContinue | Where-Object { $_.Enabled -eq 'True' -and $_.Action -eq 'Allow' };" +
                "Write-Output ('FW=' + [bool]$fw);" +
                "$prof = Get-NetConnectionProfile -ErrorAction SilentlyContinue | Select-Object -First 1;" +
                "if ($prof) { Write-Output ('NET=' + $prof.NetworkCategory) } else { Write-Output 'NET=Unknown' };" +
                "$task = Get-ScheduledTask -TaskName '" + AppConstants.TaskName + "' -ErrorAction SilentlyContinue;" +
                "Write-Output ('TASK=' + [bool]$task);" +
                "$pwr = powercfg /q SCHEME_CURRENT SUB_SLEEP STANDBYIDLE 2>$null | Select-String 'Current AC Power Setting Index';" +
                "if ($pwr) { $m = [regex]::Match($pwr.Line, '0x([0-9a-fA-F]+)'); if ($m.Success) { Write-Output ('SLEEP=' + [int]([Convert]::ToInt32($m.Groups[1].Value, 16) / 60)) } else { Write-Output 'SLEEP=-1' } } else { Write-Output 'SLEEP=-1' };";

            var r = ProcessHelper.RunPowerShell(ps, 10000);
            foreach (string raw in r.StdOut.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string line = raw.Trim();
                if (line.StartsWith("FW=")) info.FirewallOpen = string.Equals(line.Substring(3), "True", StringComparison.OrdinalIgnoreCase);
                else if (line.StartsWith("NET=")) info.NetworkCategory = line.Substring(4);
                else if (line.StartsWith("TASK=")) info.AutoStartEnabled = string.Equals(line.Substring(5), "True", StringComparison.OrdinalIgnoreCase);
                else if (line.StartsWith("SLEEP="))
                {
                    int mins;
                    if (int.TryParse(line.Substring(6), out mins)) info.SleepMinutesAc = mins;
                }
            }
            return info;
        }

        public static void EnsureFirewallRule(int port)
        {
            string ruleName = AppConstants.FirewallRulePrefix + " (TCP " + port + ")";
            string ps =
                "Get-NetFirewallRule -DisplayName '" + AppConstants.FirewallRulePrefix + "*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue;" +
                "New-NetFirewallRule -DisplayName '" + ruleName.Replace("'", "''") + "' -Direction Inbound -Action Allow -Protocol TCP -LocalPort " + port + " -Profile Private,Domain | Out-Null;";
            var r = ProcessHelper.RunPowerShell(ps, 15000);
            if (r.ExitCode != 0) throw new Exception("Failed to configure Windows Firewall: " + r.Combined);
        }

        public static void RemoveFirewallRules()
        {
            string ps = "Get-NetFirewallRule -DisplayName '" + AppConstants.FirewallRulePrefix + "*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue;";
            ProcessHelper.RunPowerShell(ps, 10000);
        }

        public static void SwitchNetworkToPrivate()
        {
            string ps = "Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Public' } | Set-NetConnectionProfile -NetworkCategory Private";
            var r = ProcessHelper.RunPowerShell(ps, 15000);
            if (r.ExitCode != 0) throw new Exception("Failed to set network profile to Private: " + r.Combined);
        }

        public static void DisableAcSleep()
        {
            var r = ProcessHelper.Run("powercfg.exe", "/change standby-timeout-ac 0", null, 10000, null);
            if (r.ExitCode != 0) throw new Exception("Failed to disable Windows sleep: " + r.Combined);
        }

        public static void SetAutoStart(string installDir, bool enable)
        {
            if (!enable)
            {
                string psOff = "Unregister-ScheduledTask -TaskName '" + AppConstants.TaskName + "' -Confirm:$false -ErrorAction SilentlyContinue";
                ProcessHelper.RunPowerShell(psOff, 10000);
                return;
            }

            string exePath = Path.Combine(installDir, AppConstants.ControlExeName);
            string escapedExe = exePath.Replace("'", "''");
            string escapedDir = installDir.Replace("'", "''");
            string psOn =
                "Unregister-ScheduledTask -TaskName '" + AppConstants.TaskName + "' -Confirm:$false -ErrorAction SilentlyContinue;" +
                "$action = New-ScheduledTaskAction -Execute '" + escapedExe + "' -Argument '--daemon' -WorkingDirectory '" + escapedDir + "';" +
                "$trigger = New-ScheduledTaskTrigger -AtStartup;" +
                "$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest;" +
                "$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1);" +
                "Register-ScheduledTask -TaskName '" + AppConstants.TaskName + "' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Contract Manager LAN Server (Node.js + PostgreSQL)' | Out-Null;";
            var r = ProcessHelper.RunPowerShell(psOn, 15000);
            if (r.ExitCode != 0) throw new Exception("Failed to register startup task: " + r.Combined);
        }
    }

    public class ServerStatusSnapshot
    {
        public bool NodeRunning;
        public bool ApiHealthy;
        public string ApiDialect = "";
        public bool PostgresRunning;
        public bool IsPortableDb;
    }

    public class ServerRuntime
    {
        public readonly string InstallDir;
        public string NodeExe { get { return Path.Combine(InstallDir, "runtime", "node", "node.exe"); } }
        public string PgBinDir { get { return Path.Combine(InstallDir, "runtime", "postgres", "bin"); } }
        public string BackendDir { get { return Path.Combine(InstallDir, "app", "backend"); } }
        public string BackendEntry { get { return Path.Combine(BackendDir, "dist", "index.js"); } }
        public string DataDir { get { return Path.Combine(InstallDir, "data"); } }
        public string AppDataDir { get { return Path.Combine(DataDir, "app"); } }
        public string PgDataDir { get { return Path.Combine(DataDir, "pgdata"); } }
        public string LogsDir { get { return Path.Combine(DataDir, "logs"); } }
        public string ServerLogPath { get { return Path.Combine(LogsDir, "server.log"); } }
        public string PostgresLogPath { get { return Path.Combine(LogsDir, "postgres.log"); } }

        public ServerRuntime(string installDir)
        {
            InstallDir = Path.GetFullPath(installDir).TrimEnd('\\');
        }

        public void EnsureDirs()
        {
            Directory.CreateDirectory(DataDir);
            Directory.CreateDirectory(AppDataDir);
            Directory.CreateDirectory(LogsDir);
        }

        public void GrantDataPermissions()
        {
            EnsureDirs();
            // Grant Authenticated Users (S-1-5-11) and Users (S-1-5-32-545) Modify rights on data folder
            // so PostgreSQL's CreateRestrictedToken process can always read/write pgdata and logs inside Program Files.
            ProcessHelper.Run("icacls.exe", "\"" + DataDir + "\" /grant \"*S-1-5-11:(OI)(CI)M\" /grant \"*S-1-5-32-545:(OI)(CI)M\" /T /Q", null, 30000, null);
        }

        public void AppendLog(string message)
        {
            try
            {
                EnsureDirs();
                RotateIfLarge(ServerLogPath);
                string line = string.Format("[{0:yyyy-MM-dd HH:mm:ss}] [Control] {1}\r\n", DateTime.Now, message);
                File.AppendAllText(ServerLogPath, line, Encoding.UTF8);
            }
            catch { }
        }

        private static void RotateIfLarge(string logPath)
        {
            try
            {
                if (File.Exists(logPath) && new FileInfo(logPath).Length > 5 * 1024 * 1024)
                {
                    string oldPath = logPath + ".old";
                    if (File.Exists(oldPath)) File.Delete(oldPath);
                    File.Move(logPath, oldPath);
                }
            }
            catch { }
        }

        public bool IsValidPgIdentifier(string id)
        {
            return !string.IsNullOrEmpty(id) && Regex.IsMatch(id, "^[a-zA-Z_][a-zA-Z0-9_]*$");
        }

        // ---- PostgreSQL (Portable & External) ----

        public bool IsPostgresReady(ServerConfig cfg)
        {
            string pgIsReady = Path.Combine(PgBinDir, "pg_isready.exe");
            if (!File.Exists(pgIsReady)) return false;
            string host = cfg.IsPortableDb ? "127.0.0.1" : cfg.PgHost;
            var r = ProcessHelper.Run(pgIsReady, string.Format("-h \"{0}\" -p {1} -t 2", host, cfg.PgPort), PgBinDir, 5000, null);
            return r.ExitCode == 0;
        }

        public void EnsurePortableClusterInitialized(ServerConfig cfg, Action<string> logCallback)
        {
            EnsureDirs();
            string pgVersionFile = Path.Combine(PgDataDir, "PG_VERSION");
            if (File.Exists(pgVersionFile)) return;

            if (logCallback != null) logCallback("Initializing built-in PostgreSQL 18 cluster...");
            Directory.CreateDirectory(PgDataDir);
            GrantDataPermissions();

            string initdb = Path.Combine(PgBinDir, "initdb.exe");
            if (!File.Exists(initdb)) throw new Exception("Bundled initdb.exe not found at: " + initdb);

            string pwFile = Path.Combine(LogsDir, ".pgpw_" + ServerConfig.GenerateRandomHex(6) + ".tmp");
            File.WriteAllText(pwFile, cfg.PgPassword, Encoding.ASCII);
            try
            {
                string args = string.Format("-D \"{0}\" -U \"{1}\" --pwfile=\"{2}\" -E UTF8 --no-locale --auth=scram-sha-256",
                    PgDataDir, cfg.PgUser, pwFile);
                var r = ProcessHelper.Run(initdb, args, PgBinDir, 90000, null);
                if (r.ExitCode != 0)
                {
                    throw new Exception("initdb failed: " + r.Combined);
                }
            }
            finally
            {
                try { if (File.Exists(pwFile)) File.Delete(pwFile); } catch { }
            }

            // Start temporarily and create target database
            StartPortablePostgres(cfg);
            EnsurePortableDatabaseExists(cfg, logCallback);
        }

        public void EnsurePortableDatabaseExists(ServerConfig cfg, Action<string> logCallback)
        {
            if (!IsValidPgIdentifier(cfg.PgDb) || !IsValidPgIdentifier(cfg.PgUser))
                throw new Exception("Invalid PostgreSQL database or username.");

            string psql = Path.Combine(PgBinDir, "psql.exe");
            var env = new Dictionary<string, string>();
            env["PGPASSWORD"] = cfg.PgPassword;

            var chk = ProcessHelper.Run(psql,
                string.Format("-h 127.0.0.1 -p {0} -U \"{1}\" -d postgres -tAc \"SELECT 1 FROM pg_database WHERE datname = '{2}'\"",
                    cfg.PgPort, cfg.PgUser, cfg.PgDb),
                PgBinDir, 15000, env);
            if (chk.ExitCode != 0)
                throw new Exception("Failed to check portable PostgreSQL database: " + chk.Combined);

            if (chk.StdOut.Trim() != "1")
            {
                if (logCallback != null) logCallback("Creating PostgreSQL database '" + cfg.PgDb + "'...");
                var mk = ProcessHelper.Run(psql,
                    string.Format("-h 127.0.0.1 -p {0} -U \"{1}\" -d postgres -v ON_ERROR_STOP=1 -c \"CREATE DATABASE \\\"{2}\\\" OWNER \\\"{1}\\\";\"",
                        cfg.PgPort, cfg.PgUser, cfg.PgDb),
                    PgBinDir, 15000, env);
                if (mk.ExitCode != 0)
                    throw new Exception("Failed to create database: " + mk.Combined);
            }
        }

        public void StartPortablePostgres(ServerConfig cfg)
        {
            if (!cfg.IsPortableDb) return;
            EnsureDirs();
            if (IsPostgresReady(cfg)) return;

            string pgVersionFile = Path.Combine(PgDataDir, "PG_VERSION");
            if (!File.Exists(pgVersionFile))
            {
                EnsurePortableClusterInitialized(cfg, null);
                if (IsPostgresReady(cfg)) return;
            }

            // Clean up stale postmaster.pid if postgres crashed on power loss
            string pidFile = Path.Combine(PgDataDir, "postmaster.pid");
            if (File.Exists(pidFile) && !IsOurPostgresProcessRunning())
            {
                try { File.Delete(pidFile); } catch { }
            }

            RotateIfLarge(PostgresLogPath);
            string pgCtl = Path.Combine(PgBinDir, "pg_ctl.exe");
            string args = string.Format("-D \"{0}\" -l \"{1}\" -o \"-p {2} -h 127.0.0.1\" -w -t 30 start",
                PgDataDir, PostgresLogPath, cfg.PgPort);
            int code = ProcessHelper.RunNoRedirect(pgCtl, args, PgBinDir, 40000);
            if (code != 0 && !IsPostgresReady(cfg))
            {
                string pgTail = ReadLogTail(PostgresLogPath, 1500);
                throw new Exception("Failed to start built-in PostgreSQL on port " + cfg.PgPort + " (exit " + code + ").\r\n" + pgTail);
            }
            AppendLog("Built-in PostgreSQL started on 127.0.0.1:" + cfg.PgPort);
        }

        public void StopPortablePostgres(ServerConfig cfg)
        {
            if (!Directory.Exists(PgDataDir) || !File.Exists(Path.Combine(PgDataDir, "PG_VERSION"))) return;
            string pgCtl = Path.Combine(PgBinDir, "pg_ctl.exe");
            if (File.Exists(pgCtl))
            {
                ProcessHelper.Run(pgCtl, string.Format("-D \"{0}\" -m fast -w -t 20 stop", PgDataDir), PgBinDir, 25000, null);
            }
            // Fallback: terminate any remaining postgres.exe from our runtime folder
            string normBin = Path.GetFullPath(PgBinDir).TrimEnd('\\') + "\\";
            foreach (var p in Process.GetProcessesByName("postgres"))
            {
                try
                {
                    string f = p.MainModule.FileName;
                    if (Path.GetFullPath(f).StartsWith(normBin, StringComparison.OrdinalIgnoreCase))
                    {
                        if (!p.HasExited) { p.Kill(); p.WaitForExit(5000); }
                    }
                }
                catch { }
            }
            AppendLog("Built-in PostgreSQL stopped.");
        }

        private bool IsOurPostgresProcessRunning()
        {
            string normBin = Path.GetFullPath(PgBinDir).TrimEnd('\\') + "\\";
            foreach (var p in Process.GetProcessesByName("postgres"))
            {
                try
                {
                    string f = p.MainModule.FileName;
                    if (Path.GetFullPath(f).StartsWith(normBin, StringComparison.OrdinalIgnoreCase) && !p.HasExited)
                        return true;
                }
                catch { }
            }
            return false;
        }

        public string TestExternalPostgres(string host, int port, string dbName, string user, string password)
        {
            string psql = Path.Combine(PgBinDir, "psql.exe");
            if (!File.Exists(psql)) return "Bundled psql.exe not found.";
            var env = new Dictionary<string, string>();
            env["PGPASSWORD"] = password ?? "";
            var r = ProcessHelper.Run(psql,
                string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d \"{3}\" -tAc \"SELECT version()\"", host, port, user, dbName),
                PgBinDir, 10000, env);
            if (r.ExitCode != 0) return "Connection failed: " + r.Combined;
            return "OK: " + r.StdOut;
        }

        public void CreateExternalDatabase(string host, int port, string adminUser, string adminPassword, string targetDb, string targetUser, string targetPassword)
        {
            if (!IsValidPgIdentifier(targetDb) || !IsValidPgIdentifier(targetUser))
                throw new Exception("Database name and username must contain only letters, numbers, and underscores.");

            string psql = Path.Combine(PgBinDir, "psql.exe");
            var env = new Dictionary<string, string>();
            env["PGPASSWORD"] = adminPassword ?? "";
            string escapedPwd = (targetPassword ?? "").Replace("'", "''");

            var roleCheck = ProcessHelper.Run(psql,
                string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d postgres -tAc \"SELECT 1 FROM pg_roles WHERE rolname = '{3}'\"",
                    host, port, adminUser, targetUser), PgBinDir, 15000, env);
            if (roleCheck.ExitCode != 0)
                throw new Exception("Could not connect as '" + adminUser + "': " + roleCheck.Combined);

            string roleSql = roleCheck.StdOut.Trim() == "1"
                ? string.Format("ALTER ROLE \\\"{0}\\\" WITH LOGIN PASSWORD '{1}';", targetUser, escapedPwd)
                : string.Format("CREATE ROLE \\\"{0}\\\" LOGIN PASSWORD '{1}';", targetUser, escapedPwd);
            var roleRes = ProcessHelper.Run(psql,
                string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d postgres -v ON_ERROR_STOP=1 -c \"{3}\"",
                    host, port, adminUser, roleSql), PgBinDir, 15000, env);
            if (roleRes.ExitCode != 0) throw new Exception("Failed to configure role: " + roleRes.Combined);

            var dbCheck = ProcessHelper.Run(psql,
                string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d postgres -tAc \"SELECT 1 FROM pg_database WHERE datname = '{3}'\"",
                    host, port, adminUser, targetDb), PgBinDir, 15000, env);
            if (dbCheck.StdOut.Trim() != "1")
            {
                var dbRes = ProcessHelper.Run(psql,
                    string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d postgres -v ON_ERROR_STOP=1 -c \"CREATE DATABASE \\\"{3}\\\" OWNER \\\"{4}\\\";\"",
                        host, port, adminUser, targetDb, targetUser), PgBinDir, 15000, env);
                if (dbRes.ExitCode != 0) throw new Exception("Failed to create database: " + dbRes.Combined);
            }
            else
            {
                ProcessHelper.Run(psql,
                    string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d postgres -v ON_ERROR_STOP=1 -c \"ALTER DATABASE \\\"{3}\\\" OWNER TO \\\"{4}\\\";\"",
                        host, port, adminUser, targetDb, targetUser), PgBinDir, 15000, env);
            }

            var grantRes = ProcessHelper.Run(psql,
                string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d \"{3}\" -v ON_ERROR_STOP=1 -c \"GRANT ALL ON SCHEMA public TO \\\"{4}\\\"; ALTER SCHEMA public OWNER TO \\\"{4}\\\";\"",
                    host, port, adminUser, targetDb, targetUser), PgBinDir, 15000, env);
            if (grantRes.ExitCode != 0) throw new Exception("Failed to grant schema permissions: " + grantRes.Combined);
        }

        // ---- Node.js Server Lifecycle ----

        public List<Process> FindOurNodeProcesses()
        {
            var found = new List<Process>();
            string normNode = Path.GetFullPath(NodeExe);
            foreach (var p in Process.GetProcessesByName("node"))
            {
                try
                {
                    string f = p.MainModule.FileName;
                    if (string.Equals(Path.GetFullPath(f), normNode, StringComparison.OrdinalIgnoreCase) && !p.HasExited)
                    {
                        found.Add(p);
                    }
                }
                catch { }
            }
            return found;
        }

        public bool IsNodeRunning()
        {
            return FindOurNodeProcesses().Count > 0;
        }

        public bool CheckApiHealth(int port, out string dialect)
        {
            dialect = "";
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
                req.Timeout = 2000;
                req.ReadWriteTimeout = 2000;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string body = sr.ReadToEnd();
                    if (body.Contains("\"ok\":true"))
                    {
                        var m = Regex.Match(body, "\"dialect\"\\s*:\\s*\"([^\"]+)\"");
                        if (m.Success) dialect = m.Groups[1].Value;
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        public ServerStatusSnapshot GetStatus(ServerConfig cfg)
        {
            var s = new ServerStatusSnapshot();
            s.IsPortableDb = cfg.IsPortableDb;
            s.PostgresRunning = IsPostgresReady(cfg);
            s.NodeRunning = IsNodeRunning();
            string d;
            s.ApiHealthy = CheckApiHealth(cfg.Port, out d);
            s.ApiDialect = d;
            if (s.ApiHealthy) s.NodeRunning = true;
            return s;
        }

        public void StartNode(ServerConfig cfg)
        {
            EnsureDirs();
            cfg.SyncBackendEnv(InstallDir);

            if (IsNodeRunning()) return;
            if (!File.Exists(NodeExe)) throw new Exception("Bundled node.exe not found at: " + NodeExe);
            if (!File.Exists(BackendEntry)) throw new Exception("Backend entry not found at: " + BackendEntry);

            RotateIfLarge(ServerLogPath);
            AppendLog("Starting Node.js server on port " + cfg.Port + " (DB mode: " + cfg.DbMode + ")...");

            // Launch via cmd.exe so stdout/stderr stay attached to server.log independently of the Control Panel UI
            string cmdArgs = string.Format("/d /c \"\"{0}\" \"{1}\" >> \"{2}\" 2>&1\"",
                NodeExe, BackendEntry, ServerLogPath);

            var psi = new ProcessStartInfo();
            psi.FileName = "cmd.exe";
            psi.Arguments = cmdArgs;
            psi.WorkingDirectory = BackendDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);

            // Wait up to 20 seconds for /api/health
            string dialect = "";
            for (int i = 0; i < 40; i++)
            {
                Thread.Sleep(500);
                if (CheckApiHealth(cfg.Port, out dialect))
                {
                    AppendLog("Server is healthy (DB dialect: " + dialect + ").");
                    return;
                }
                if (i > 4 && !IsNodeRunning())
                {
                    throw new Exception("Node.js server exited unexpectedly. Check the Logs tab (server.log) for details.");
                }
            }
            throw new Exception("Server did not respond on http://127.0.0.1:" + cfg.Port + "/api/health within 20 seconds. Check server.log.");
        }

        public void StopNode()
        {
            var procs = FindOurNodeProcesses();
            foreach (var p in procs)
            {
                try
                {
                    if (!p.HasExited)
                    {
                        p.Kill();
                        p.WaitForExit(5000);
                    }
                }
                catch { }
            }
            if (procs.Count > 0) AppendLog("Node.js server stopped.");
        }

        public void StartAll(ServerConfig cfg)
        {
            if (cfg.IsPortableDb)
            {
                StartPortablePostgres(cfg);
                EnsurePortableDatabaseExists(cfg, null);
            }
            else
            {
                if (!IsPostgresReady(cfg))
                {
                    throw new Exception("External PostgreSQL at " + cfg.PgHost + ":" + cfg.PgPort + " is not reachable.");
                }
            }
            StartNode(cfg);
        }

        public void StopAll(ServerConfig cfg)
        {
            // Stop scheduled task if running so it doesn't restart the daemon
            ProcessHelper.RunPowerShell("Stop-ScheduledTask -TaskName '" + AppConstants.TaskName + "' -ErrorAction SilentlyContinue", 5000);
            StopNode();
            if (cfg.IsPortableDb)
            {
                StopPortablePostgres(cfg);
            }
        }

        public void RestartAll(ServerConfig cfg)
        {
            StopNode();
            if (cfg.IsPortableDb)
            {
                StopPortablePostgres(cfg);
                Thread.Sleep(500);
            }
            StartAll(cfg);
        }

        // ---- Backup & Restore ----

        public string BackupAll(ServerConfig cfg, string parentBackupDir)
        {
            if (cfg.IsPortableDb && !IsPostgresReady(cfg))
            {
                StartPortablePostgres(cfg);
            }

            string stamp = DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss");
            string destDir = Path.Combine(parentBackupDir, "ContractServer_Backup_" + stamp);
            Directory.CreateDirectory(destDir);

            string pgDump = Path.Combine(PgBinDir, "pg_dump.exe");
            string dumpFile = Path.Combine(destDir, "database.dump");
            string host = cfg.IsPortableDb ? "127.0.0.1" : cfg.PgHost;
            var env = new Dictionary<string, string>();
            env["PGPASSWORD"] = cfg.PgPassword;

            var r = ProcessHelper.Run(pgDump,
                string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d \"{3}\" --format=custom --file=\"{4}\"",
                    host, cfg.PgPort, cfg.PgUser, cfg.PgDb, dumpFile),
                PgBinDir, 120000, env);
            if (r.ExitCode != 0)
            {
                throw new Exception("pg_dump failed: " + r.Combined);
            }

            foreach (string sub in new[] { "templates", "assets", "fonts", "archive" })
            {
                string src = Path.Combine(AppDataDir, sub);
                if (Directory.Exists(src))
                {
                    CopyDirectory(src, Path.Combine(destDir, sub));
                }
            }

            File.WriteAllText(Path.Combine(destDir, "backup-info.txt"),
                "Contract Manager LAN Server Backup\r\n" +
                "Created: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "\r\n" +
                "Database: " + cfg.PgDb + " (Mode: " + cfg.DbMode + ")\r\n",
                Encoding.UTF8);

            AppendLog("Backup created at: " + destDir);
            return destDir;
        }

        public void RestoreAll(ServerConfig cfg, string backupFolder)
        {
            string dumpFile = Path.Combine(backupFolder, "database.dump");
            if (!File.Exists(dumpFile))
                throw new Exception("Selected folder does not contain database.dump.");

            bool wasRunning = IsNodeRunning();
            StopNode();
            if (cfg.IsPortableDb && !IsPostgresReady(cfg))
            {
                StartPortablePostgres(cfg);
            }

            string pgRestore = Path.Combine(PgBinDir, "pg_restore.exe");
            string host = cfg.IsPortableDb ? "127.0.0.1" : cfg.PgHost;
            var env = new Dictionary<string, string>();
            env["PGPASSWORD"] = cfg.PgPassword;

            var r = ProcessHelper.Run(pgRestore,
                string.Format("-h \"{0}\" -p {1} -U \"{2}\" -d \"{3}\" --clean --if-exists --no-owner --no-privileges \"{4}\"",
                    host, cfg.PgPort, cfg.PgUser, cfg.PgDb, dumpFile),
                PgBinDir, 120000, env);
            if (r.ExitCode != 0)
            {
                // pg_restore sometimes exits 1 on harmless warnings when objects didn't exist yet; verify DB still accessible
                if (!IsPostgresReady(cfg))
                    throw new Exception("pg_restore failed: " + r.Combined);
            }

            foreach (string sub in new[] { "templates", "assets", "fonts", "archive" })
            {
                string src = Path.Combine(backupFolder, sub);
                if (Directory.Exists(src))
                {
                    CopyDirectory(src, Path.Combine(AppDataDir, sub));
                }
            }

            AppendLog("Restored backup from: " + backupFolder);
            if (wasRunning) StartNode(cfg);
        }

        public static void CopyDirectory(string sourceDir, string destDir)
        {
            Directory.CreateDirectory(destDir);
            foreach (string file in Directory.GetFiles(sourceDir))
            {
                File.Copy(file, Path.Combine(destDir, Path.GetFileName(file)), true);
            }
            foreach (string dir in Directory.GetDirectories(sourceDir))
            {
                CopyDirectory(dir, Path.Combine(destDir, Path.GetFileName(dir)));
            }
        }

        public static string ReadLogTail(string path, int maxChars)
        {
            if (!File.Exists(path)) return "";
            try
            {
                using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    if (fs.Length > maxChars) fs.Seek(-maxChars, SeekOrigin.End);
                    using (var sr = new StreamReader(fs, Encoding.UTF8))
                    {
                        return sr.ReadToEnd();
                    }
                }
            }
            catch (Exception ex)
            {
                return "(Unable to read log: " + ex.Message + ")";
            }
        }
    }
}
