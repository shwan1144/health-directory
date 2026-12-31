using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Contract Manager LAN Server Control Panel")]
[assembly: AssemblyDescription("Control panel and background runner for Contract Manager LAN Server")]
[assembly: AssemblyProduct("Contract Manager LAN Server")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace ContractManagerLan
{
    static class NativeWin32
    {
        public const int HWND_BROADCAST = 0xFFFF;
        public static readonly int WM_SHOWME = RegisterWindowMessage("WM_CONTRACT_MANAGER_SERVER_CONTROL_SHOW");

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int RegisterWindowMessage(string message);

        [DllImport("user32.dll")]
        public static extern bool PostMessage(IntPtr hwnd, int msg, IntPtr wparam, IntPtr lparam);
    }

    public class ServerControlForm : Form
    {
        private readonly string _installDir;
        private readonly ServerRuntime _runtime;
        private ServerConfig _cfg;
        private ServerStatusSnapshot _lastStatus = new ServerStatusSnapshot();
        private SystemHealthInfo _lastHealth = new SystemHealthInfo();
        private bool _busy = false;
        private bool _allowExit = false;
        private bool _shownTrayBalloon = false;
        private string _lastQrUrl = "";

        // Header
        private Panel _headerPanel;
        private Label _lblTitle;
        private Label _lblSubtitle;
        private Button _btnLang;

        // Status bar card
        private Panel _statusCard;
        private Label _lblServerDot;
        private Label _lblServerState;
        private Label _lblPgState;
        private Button _btnTogglePower;
        private Button _btnRestart;
        private Button _btnOpenBrowser;

        // Tabs
        private TabControl _tabs;
        private TabPage _tabLan;
        private TabPage _tabSettings;
        private TabPage _tabBackup;
        private TabPage _tabLogs;

        // Tab 1: LAN Status
        private Label _lblPrimaryUrlCaption;
        private TextBox _txtPrimaryUrl;
        private Button _btnCopyUrl;
        private Button _btnRefreshLan;
        private Label _lblAdaptersCaption;
        private ListBox _lstAdapters;
        private GroupBox _grpQr;
        private PictureBox _picQr;
        private Label _lblQrHint;

        private GroupBox _grpHealth;
        private Label _lblFwStatus;
        private Button _btnFixFw;
        private Label _lblNetProfStatus;
        private Button _btnFixNetProf;
        private Label _lblSleepStatus;
        private Button _btnFixSleep;
        private Label _lblIpTypeStatus;

        // Tab 2: Settings
        private Label _lblPort;
        private NumericUpDown _numPort;
        private Label _lblPortHint;
        private GroupBox _grpDb;
        private RadioButton _rbPortable;
        private RadioButton _rbExternal;
        private Label _lblPgHost;
        private TextBox _txtPgHost;
        private Label _lblPgPort;
        private NumericUpDown _numPgPort;
        private Label _lblPgDb;
        private TextBox _txtPgDb;
        private Label _lblPgUser;
        private TextBox _txtPgUser;
        private Label _lblPgPass;
        private TextBox _txtPgPass;
        private Button _btnTestDb;
        private CheckBox _chkAutoStart;
        private CheckBox _chkMinToTray;
        private Button _btnSaveSettings;

        // Tab 3: Backup & Data
        private Label _lblBackupDesc;
        private Button _btnBackupNow;
        private Button _btnRestoreBackup;
        private Button _btnOpenDataDir;
        private Button _btnOpenInstallDir;
        private Label _lblBackupResult;

        // Tab 4: Logs
        private RadioButton _rbLogServer;
        private RadioButton _rbLogPg;
        private Button _btnRefreshLog;
        private Button _btnClearLog;
        private Button _btnOpenLogsDir;
        private TextBox _txtLogs;

        // Tray & timers
        private NotifyIcon _trayIcon;
        private ContextMenuStrip _trayMenu;
        private ToolStripMenuItem _miOpenPanel;
        private ToolStripMenuItem _miOpenWeb;
        private ToolStripMenuItem _miCopyUrl;
        private ToolStripMenuItem _miStart;
        private ToolStripMenuItem _miStop;
        private ToolStripMenuItem _miRestart;
        private ToolStripMenuItem _miExitUiOnly;
        private ToolStripMenuItem _miStopAndExit;
        private System.Windows.Forms.Timer _pollTimer;

        private bool IsKu { get { return _cfg.IsKurdish; } }
        private string T(string en, string ku) { return IsKu ? ku : en; }

        public ServerControlForm(string installDir, bool startMinimized)
        {
            _installDir = installDir;
            _runtime = new ServerRuntime(installDir);
            _cfg = ServerConfig.Load(installDir);

            InitializeUi();
            ApplyLanguage();
            BuildTrayIcon();

            _pollTimer = new System.Windows.Forms.Timer();
            _pollTimer.Interval = 3500;
            _pollTimer.Tick += delegate { RefreshLiveStateAsync(false); };
            _pollTimer.Start();

            Shown += delegate
            {
                RefreshLiveStateAsync(true);
                if (startMinimized)
                {
                    Hide();
                }
            };
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeWin32.WM_SHOWME)
            {
                RestoreFromTray();
            }
            base.WndProc(ref m);
        }

        private void InitializeUi()
        {
            Text = AppConstants.ProductNameEn;
            Size = new Size(820, 640);
            MinimumSize = new Size(780, 600);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(244, 247, 250);
            Font = new Font("Segoe UI", 9.5f);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            // Header
            _headerPanel = new Panel();
            _headerPanel.Dock = DockStyle.Top;
            _headerPanel.Height = 68;
            _headerPanel.BackColor = Color.FromArgb(15, 76, 92);

            _lblTitle = new Label();
            _lblTitle.ForeColor = Color.White;
            _lblTitle.Font = new Font("Segoe UI", 14f, FontStyle.Bold);
            _lblTitle.AutoSize = true;
            _lblTitle.Location = new Point(18, 10);

            _lblSubtitle = new Label();
            _lblSubtitle.ForeColor = Color.FromArgb(203, 232, 238);
            _lblSubtitle.Font = new Font("Segoe UI", 9f);
            _lblSubtitle.AutoSize = true;
            _lblSubtitle.Location = new Point(20, 38);

            _btnLang = new Button();
            _btnLang.Size = new Size(105, 32);
            _btnLang.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            _btnLang.Location = new Point(ClientSize.Width - 125, 18);
            _btnLang.FlatStyle = FlatStyle.Flat;
            _btnLang.FlatAppearance.BorderColor = Color.FromArgb(148, 210, 224);
            _btnLang.BackColor = Color.FromArgb(22, 98, 117);
            _btnLang.ForeColor = Color.White;
            _btnLang.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _btnLang.Cursor = Cursors.Hand;
            _btnLang.Click += delegate
            {
                _cfg.Language = IsKu ? "en" : "ckb";
                try { _cfg.Save(_installDir); } catch { }
                ApplyLanguage();
                UpdateStatusWidgets();
            };

            _headerPanel.Controls.Add(_lblTitle);
            _headerPanel.Controls.Add(_lblSubtitle);
            _headerPanel.Controls.Add(_btnLang);
            Controls.Add(_headerPanel);

            // Status / Power card
            _statusCard = new Panel();
            _statusCard.Dock = DockStyle.Top;
            _statusCard.Height = 86;
            _statusCard.BackColor = Color.White;
            _statusCard.Padding = new Padding(16, 10, 16, 10);

            _lblServerDot = new Label();
            _lblServerDot.Text = "●";
            _lblServerDot.Font = new Font("Segoe UI", 20f, FontStyle.Bold);
            _lblServerDot.ForeColor = Color.Gray;
            _lblServerDot.AutoSize = true;
            _lblServerDot.Location = new Point(16, 14);

            _lblServerState = new Label();
            _lblServerState.Font = new Font("Segoe UI", 12f, FontStyle.Bold);
            _lblServerState.ForeColor = Color.FromArgb(30, 41, 59);
            _lblServerState.AutoSize = true;
            _lblServerState.Location = new Point(48, 16);

            _lblPgState = new Label();
            _lblPgState.Font = new Font("Segoe UI", 9f);
            _lblPgState.ForeColor = Color.FromArgb(71, 85, 105);
            _lblPgState.AutoSize = true;
            _lblPgState.Location = new Point(48, 44);

            _btnTogglePower = CreateFlatButton(Color.FromArgb(16, 130, 74), Color.White, 155, 38);
            _btnTogglePower.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            _btnTogglePower.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            _btnTogglePower.Location = new Point(ClientSize.Width - 425, 22);
            _btnTogglePower.Click += delegate { ToggleServerPowerAsync(); };

            _btnRestart = CreateFlatButton(Color.FromArgb(71, 85, 105), Color.White, 105, 38);
            _btnRestart.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            _btnRestart.Location = new Point(ClientSize.Width - 262, 22);
            _btnRestart.Click += delegate { RestartServerAsync(); };

            _btnOpenBrowser = CreateFlatButton(Color.FromArgb(15, 118, 110), Color.White, 132, 38);
            _btnOpenBrowser.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            _btnOpenBrowser.Location = new Point(ClientSize.Width - 149, 22);
            _btnOpenBrowser.Click += delegate { OpenInBrowser(); };

            _statusCard.Controls.Add(_lblServerDot);
            _statusCard.Controls.Add(_lblServerState);
            _statusCard.Controls.Add(_lblPgState);
            _statusCard.Controls.Add(_btnTogglePower);
            _statusCard.Controls.Add(_btnRestart);
            _statusCard.Controls.Add(_btnOpenBrowser);

            var divider = new Panel();
            divider.Dock = DockStyle.Bottom;
            divider.Height = 1;
            divider.BackColor = Color.FromArgb(226, 232, 240);
            _statusCard.Controls.Add(divider);
            Controls.Add(_statusCard);

            // TabControl
            _tabs = new TabControl();
            _tabs.Dock = DockStyle.Fill;
            _tabs.Font = new Font("Segoe UI", 9.5f);
            _tabs.Padding = new Point(12, 6);
            _tabs.SelectedIndexChanged += delegate
            {
                if (_tabs.SelectedTab == _tabLogs) RefreshLogText();
            };

            _tabLan = new TabPage();
            _tabLan.BackColor = Color.FromArgb(248, 250, 252);
            _tabLan.Padding = new Padding(14);
            BuildLanTab();

            _tabSettings = new TabPage();
            _tabSettings.BackColor = Color.FromArgb(248, 250, 252);
            _tabSettings.Padding = new Padding(14);
            BuildSettingsTab();

            _tabBackup = new TabPage();
            _tabBackup.BackColor = Color.FromArgb(248, 250, 252);
            _tabBackup.Padding = new Padding(14);
            BuildBackupTab();

            _tabLogs = new TabPage();
            _tabLogs.BackColor = Color.FromArgb(248, 250, 252);
            _tabLogs.Padding = new Padding(14);
            BuildLogsTab();

            _tabs.TabPages.Add(_tabLan);
            _tabs.TabPages.Add(_tabSettings);
            _tabs.TabPages.Add(_tabBackup);
            _tabs.TabPages.Add(_tabLogs);
            Controls.Add(_tabs);

            // Ensure dock z-order: header top, status below header, tabs fill remaining
            Controls.SetChildIndex(_tabs, 0);
            Controls.SetChildIndex(_statusCard, 1);
            Controls.SetChildIndex(_headerPanel, 2);

            FormClosing += OnFormClosingHandler;
        }

        private void BuildLanTab()
        {
            _lblPrimaryUrlCaption = new Label();
            _lblPrimaryUrlCaption.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _lblPrimaryUrlCaption.ForeColor = Color.FromArgb(30, 41, 59);
            _lblPrimaryUrlCaption.AutoSize = true;
            _lblPrimaryUrlCaption.Location = new Point(14, 14);

            _txtPrimaryUrl = new TextBox();
            _txtPrimaryUrl.ReadOnly = true;
            _txtPrimaryUrl.RightToLeft = RightToLeft.No;
            _txtPrimaryUrl.Font = new Font("Consolas", 12f, FontStyle.Bold);
            _txtPrimaryUrl.BackColor = Color.White;
            _txtPrimaryUrl.ForeColor = Color.FromArgb(15, 76, 92);
            _txtPrimaryUrl.Location = new Point(14, 38);
            _txtPrimaryUrl.Size = new Size(340, 28);

            _btnCopyUrl = CreateFlatButton(Color.FromArgb(37, 99, 235), Color.White, 92, 28);
            _btnCopyUrl.Location = new Point(362, 38);
            _btnCopyUrl.Click += delegate { CopyPrimaryUrl(); };

            _btnRefreshLan = CreateFlatButton(Color.FromArgb(100, 116, 139), Color.White, 90, 28);
            _btnRefreshLan.Location = new Point(460, 38);
            _btnRefreshLan.Click += delegate { RefreshLiveStateAsync(true); };

            _lblAdaptersCaption = new Label();
            _lblAdaptersCaption.Font = new Font("Segoe UI", 9f, FontStyle.Bold);
            _lblAdaptersCaption.ForeColor = Color.FromArgb(71, 85, 105);
            _lblAdaptersCaption.AutoSize = true;
            _lblAdaptersCaption.Location = new Point(14, 78);

            _lstAdapters = new ListBox();
            _lstAdapters.RightToLeft = RightToLeft.No;
            _lstAdapters.Font = new Font("Consolas", 9.5f);
            _lstAdapters.Location = new Point(14, 100);
            _lstAdapters.Size = new Size(536, 86);

            // QR Code group box on the right
            _grpQr = new GroupBox();
            _grpQr.Font = new Font("Segoe UI", 9f, FontStyle.Bold);
            _grpQr.Location = new Point(564, 12);
            _grpQr.Size = new Size(204, 230);

            _picQr = new PictureBox();
            _picQr.SizeMode = PictureBoxSizeMode.Zoom;
            _picQr.BackColor = Color.White;
            _picQr.BorderStyle = BorderStyle.FixedSingle;
            _picQr.Location = new Point(17, 24);
            _picQr.Size = new Size(170, 170);

            _lblQrHint = new Label();
            _lblQrHint.Font = new Font("Segoe UI", 8f);
            _lblQrHint.ForeColor = Color.FromArgb(71, 85, 105);
            _lblQrHint.TextAlign = ContentAlignment.MiddleCenter;
            _lblQrHint.Location = new Point(8, 198);
            _lblQrHint.Size = new Size(188, 28);

            _grpQr.Controls.Add(_picQr);
            _grpQr.Controls.Add(_lblQrHint);

            // Server Guardrails / Health checks group box
            _grpHealth = new GroupBox();
            _grpHealth.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _grpHealth.Location = new Point(14, 198);
            _grpHealth.Size = new Size(536, 206);

            _lblFwStatus = new Label();
            _lblFwStatus.Font = new Font("Segoe UI", 9.5f);
            _lblFwStatus.Location = new Point(14, 30);
            _lblFwStatus.Size = new Size(375, 28);

            _btnFixFw = CreateFlatButton(Color.FromArgb(217, 119, 6), Color.White, 128, 28);
            _btnFixFw.Location = new Point(396, 26);
            _btnFixFw.Click += delegate { RunGuardrailFix("firewall"); };

            _lblNetProfStatus = new Label();
            _lblNetProfStatus.Font = new Font("Segoe UI", 9.5f);
            _lblNetProfStatus.Location = new Point(14, 72);
            _lblNetProfStatus.Size = new Size(375, 28);

            _btnFixNetProf = CreateFlatButton(Color.FromArgb(217, 119, 6), Color.White, 128, 28);
            _btnFixNetProf.Location = new Point(396, 68);
            _btnFixNetProf.Click += delegate { RunGuardrailFix("network"); };

            _lblSleepStatus = new Label();
            _lblSleepStatus.Font = new Font("Segoe UI", 9.5f);
            _lblSleepStatus.Location = new Point(14, 114);
            _lblSleepStatus.Size = new Size(375, 28);

            _btnFixSleep = CreateFlatButton(Color.FromArgb(217, 119, 6), Color.White, 128, 28);
            _btnFixSleep.Location = new Point(396, 110);
            _btnFixSleep.Click += delegate { RunGuardrailFix("sleep"); };

            _lblIpTypeStatus = new Label();
            _lblIpTypeStatus.Font = new Font("Segoe UI", 9f);
            _lblIpTypeStatus.Location = new Point(14, 156);
            _lblIpTypeStatus.Size = new Size(510, 42);

            _grpHealth.Controls.Add(_lblFwStatus);
            _grpHealth.Controls.Add(_btnFixFw);
            _grpHealth.Controls.Add(_lblNetProfStatus);
            _grpHealth.Controls.Add(_btnFixNetProf);
            _grpHealth.Controls.Add(_lblSleepStatus);
            _grpHealth.Controls.Add(_btnFixSleep);
            _grpHealth.Controls.Add(_lblIpTypeStatus);

            _tabLan.Controls.Add(_lblPrimaryUrlCaption);
            _tabLan.Controls.Add(_txtPrimaryUrl);
            _tabLan.Controls.Add(_btnCopyUrl);
            _tabLan.Controls.Add(_btnRefreshLan);
            _tabLan.Controls.Add(_lblAdaptersCaption);
            _tabLan.Controls.Add(_lstAdapters);
            _tabLan.Controls.Add(_grpQr);
            _tabLan.Controls.Add(_grpHealth);
        }

        private void BuildSettingsTab()
        {
            _lblPort = new Label();
            _lblPort.AutoSize = true;
            _lblPort.Location = new Point(18, 20);

            _numPort = new NumericUpDown();
            _numPort.Minimum = 1;
            _numPort.Maximum = 65535;
            _numPort.Value = _cfg.Port;
            _numPort.Location = new Point(180, 17);
            _numPort.Size = new Size(90, 26);

            _lblPortHint = new Label();
            _lblPortHint.ForeColor = Color.FromArgb(100, 116, 139);
            _lblPortHint.AutoSize = true;
            _lblPortHint.Location = new Point(282, 20);

            _grpDb = new GroupBox();
            _grpDb.Location = new Point(18, 56);
            _grpDb.Size = new Size(742, 214);

            _rbPortable = new RadioButton();
            _rbPortable.AutoSize = true;
            _rbPortable.Location = new Point(16, 24);
            _rbPortable.Checked = _cfg.IsPortableDb;
            _rbPortable.CheckedChanged += delegate { UpdateDbInputsEnabled(); };

            _rbExternal = new RadioButton();
            _rbExternal.AutoSize = true;
            _rbExternal.Location = new Point(16, 52);
            _rbExternal.Checked = !_cfg.IsPortableDb;
            _rbExternal.CheckedChanged += delegate { UpdateDbInputsEnabled(); };

            _lblPgHost = new Label();
            _lblPgHost.AutoSize = true;
            _lblPgHost.Location = new Point(34, 88);
            _txtPgHost = new TextBox();
            _txtPgHost.RightToLeft = RightToLeft.No;
            _txtPgHost.Location = new Point(155, 84);
            _txtPgHost.Size = new Size(195, 25);
            _txtPgHost.Text = _cfg.PgHost;

            _lblPgPort = new Label();
            _lblPgPort.AutoSize = true;
            _lblPgPort.Location = new Point(380, 88);
            _numPgPort = new NumericUpDown();
            _numPgPort.Minimum = 1;
            _numPgPort.Maximum = 65535;
            _numPgPort.Value = _cfg.PgPort;
            _numPgPort.Location = new Point(495, 84);
            _numPgPort.Size = new Size(90, 25);

            _lblPgDb = new Label();
            _lblPgDb.AutoSize = true;
            _lblPgDb.Location = new Point(34, 124);
            _txtPgDb = new TextBox();
            _txtPgDb.RightToLeft = RightToLeft.No;
            _txtPgDb.Location = new Point(155, 120);
            _txtPgDb.Size = new Size(195, 25);
            _txtPgDb.Text = _cfg.PgDb;

            _lblPgUser = new Label();
            _lblPgUser.AutoSize = true;
            _lblPgUser.Location = new Point(380, 124);
            _txtPgUser = new TextBox();
            _txtPgUser.RightToLeft = RightToLeft.No;
            _txtPgUser.Location = new Point(495, 120);
            _txtPgUser.Size = new Size(195, 25);
            _txtPgUser.Text = _cfg.PgUser;

            _lblPgPass = new Label();
            _lblPgPass.AutoSize = true;
            _lblPgPass.Location = new Point(34, 160);
            _txtPgPass = new TextBox();
            _txtPgPass.RightToLeft = RightToLeft.No;
            _txtPgPass.UseSystemPasswordChar = true;
            _txtPgPass.Location = new Point(155, 156);
            _txtPgPass.Size = new Size(195, 25);
            _txtPgPass.Text = _cfg.PgPassword;

            _btnTestDb = CreateFlatButton(Color.FromArgb(51, 65, 85), Color.White, 155, 28);
            _btnTestDb.Location = new Point(380, 155);
            _btnTestDb.Click += delegate { TestDbConnectionAsync(); };

            _grpDb.Controls.AddRange(new Control[]
            {
                _rbPortable, _rbExternal, _lblPgHost, _txtPgHost, _lblPgPort, _numPgPort,
                _lblPgDb, _txtPgDb, _lblPgUser, _txtPgUser, _lblPgPass, _txtPgPass, _btnTestDb
            });

            _chkAutoStart = new CheckBox();
            _chkAutoStart.AutoSize = true;
            _chkAutoStart.Location = new Point(18, 286);
            _chkAutoStart.Checked = _cfg.AutoStart;

            _chkMinToTray = new CheckBox();
            _chkMinToTray.AutoSize = true;
            _chkMinToTray.Location = new Point(18, 316);
            _chkMinToTray.Checked = _cfg.MinimizeToTray;

            _btnSaveSettings = CreateFlatButton(Color.FromArgb(15, 118, 110), Color.White, 220, 38);
            _btnSaveSettings.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            _btnSaveSettings.Location = new Point(18, 358);
            _btnSaveSettings.Click += delegate { SaveSettingsAsync(); };

            _tabSettings.Controls.AddRange(new Control[]
            {
                _lblPort, _numPort, _lblPortHint, _grpDb, _chkAutoStart, _chkMinToTray, _btnSaveSettings
            });
            UpdateDbInputsEnabled();
        }

        private void BuildBackupTab()
        {
            _lblBackupDesc = new Label();
            _lblBackupDesc.Location = new Point(18, 18);
            _lblBackupDesc.Size = new Size(730, 56);
            _lblBackupDesc.ForeColor = Color.FromArgb(51, 65, 85);

            _btnBackupNow = CreateFlatButton(Color.FromArgb(15, 118, 110), Color.White, 220, 42);
            _btnBackupNow.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            _btnBackupNow.Location = new Point(18, 88);
            _btnBackupNow.Click += delegate { RunBackupAsync(); };

            _btnRestoreBackup = CreateFlatButton(Color.FromArgb(180, 83, 9), Color.White, 220, 42);
            _btnRestoreBackup.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            _btnRestoreBackup.Location = new Point(252, 88);
            _btnRestoreBackup.Click += delegate { RunRestoreAsync(); };

            _btnOpenDataDir = CreateFlatButton(Color.FromArgb(71, 85, 105), Color.White, 190, 34);
            _btnOpenDataDir.Location = new Point(18, 148);
            _btnOpenDataDir.Click += delegate
            {
                _runtime.EnsureDirs();
                Process.Start("explorer.exe", _runtime.DataDir);
            };

            _btnOpenInstallDir = CreateFlatButton(Color.FromArgb(71, 85, 105), Color.White, 190, 34);
            _btnOpenInstallDir.Location = new Point(220, 148);
            _btnOpenInstallDir.Click += delegate
            {
                Process.Start("explorer.exe", _installDir);
            };

            _lblBackupResult = new Label();
            _lblBackupResult.Location = new Point(18, 200);
            _lblBackupResult.Size = new Size(730, 80);
            _lblBackupResult.ForeColor = Color.FromArgb(15, 118, 110);
            _lblBackupResult.Font = new Font("Segoe UI", 9.5f);

            _tabBackup.Controls.AddRange(new Control[]
            {
                _lblBackupDesc, _btnBackupNow, _btnRestoreBackup, _btnOpenDataDir, _btnOpenInstallDir, _lblBackupResult
            });
        }

        private void BuildLogsTab()
        {
            _rbLogServer = new RadioButton();
            _rbLogServer.AutoSize = true;
            _rbLogServer.Checked = true;
            _rbLogServer.Location = new Point(14, 14);
            _rbLogServer.CheckedChanged += delegate { RefreshLogText(); };

            _rbLogPg = new RadioButton();
            _rbLogPg.AutoSize = true;
            _rbLogPg.Location = new Point(185, 14);
            _rbLogPg.CheckedChanged += delegate { RefreshLogText(); };

            _btnRefreshLog = CreateFlatButton(Color.FromArgb(51, 65, 85), Color.White, 95, 28);
            _btnRefreshLog.Location = new Point(445, 10);
            _btnRefreshLog.Click += delegate { RefreshLogText(); };

            _btnClearLog = CreateFlatButton(Color.FromArgb(185, 28, 28), Color.White, 95, 28);
            _btnClearLog.Location = new Point(548, 10);
            _btnClearLog.Click += delegate
            {
                string path = _rbLogPg.Checked ? _runtime.PostgresLogPath : _runtime.ServerLogPath;
                try { File.WriteAllText(path, ""); } catch { }
                RefreshLogText();
            };

            _btnOpenLogsDir = CreateFlatButton(Color.FromArgb(71, 85, 105), Color.White, 112, 28);
            _btnOpenLogsDir.Location = new Point(650, 10);
            _btnOpenLogsDir.Click += delegate
            {
                _runtime.EnsureDirs();
                Process.Start("explorer.exe", _runtime.LogsDir);
            };

            _txtLogs = new TextBox();
            _txtLogs.Multiline = true;
            _txtLogs.ReadOnly = true;
            _txtLogs.RightToLeft = RightToLeft.No;
            _txtLogs.ScrollBars = ScrollBars.Both;
            _txtLogs.WordWrap = false;
            _txtLogs.Font = new Font("Consolas", 9f);
            _txtLogs.BackColor = Color.FromArgb(15, 23, 42);
            _txtLogs.ForeColor = Color.FromArgb(226, 232, 240);
            _txtLogs.Location = new Point(14, 48);
            _txtLogs.Size = new Size(748, 354);
            _txtLogs.Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right;

            _tabLogs.Controls.AddRange(new Control[]
            {
                _rbLogServer, _rbLogPg, _btnRefreshLog, _btnClearLog, _btnOpenLogsDir, _txtLogs
            });
        }

        private void BuildTrayIcon()
        {
            _trayMenu = new ContextMenuStrip();
            _miOpenPanel = new ToolStripMenuItem("", null, delegate { RestoreFromTray(); });
            _miOpenWeb = new ToolStripMenuItem("", null, delegate { OpenInBrowser(); });
            _miCopyUrl = new ToolStripMenuItem("", null, delegate { CopyPrimaryUrl(); });
            _miStart = new ToolStripMenuItem("", null, delegate { if (!_lastStatus.NodeRunning) ToggleServerPowerAsync(); });
            _miStop = new ToolStripMenuItem("", null, delegate { if (_lastStatus.NodeRunning) ToggleServerPowerAsync(); });
            _miRestart = new ToolStripMenuItem("", null, delegate { RestartServerAsync(); });
            _miExitUiOnly = new ToolStripMenuItem("", null, delegate
            {
                _allowExit = true;
                Close();
            });
            _miStopAndExit = new ToolStripMenuItem("", null, delegate
            {
                SetBusy(true, T("Stopping server...", "وەستاندنی سێرڤەر..."));
                Task.Run(delegate
                {
                    try { _runtime.StopAll(_cfg); } catch { }
                    BeginInvoke(new Action(delegate
                    {
                        _allowExit = true;
                        Close();
                    }));
                });
            });

            _trayMenu.Items.AddRange(new ToolStripItem[]
            {
                _miOpenPanel, _miOpenWeb, _miCopyUrl,
                new ToolStripSeparator(),
                _miStart, _miStop, _miRestart,
                new ToolStripSeparator(),
                _miExitUiOnly, _miStopAndExit
            });

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = Icon ?? SystemIcons.Application;
            _trayIcon.ContextMenuStrip = _trayMenu;
            _trayIcon.Visible = true;
            _trayIcon.DoubleClick += delegate { RestoreFromTray(); };
            UpdateTrayLabels();
        }

        private void UpdateTrayLabels()
        {
            if (_trayIcon == null) return;
            _trayIcon.Text = T("Contract Manager LAN Server", "سێرڤەری تۆڕی گرێبەستەکان");
            _miOpenPanel.Text = T("Open Control Panel", "کردنەوەی پانێڵی کۆنترۆڵ");
            _miOpenWeb.Text = T("Open Web App in Browser", "کردنەوەی وێب ئەپ لە براوزەر");
            _miCopyUrl.Text = T("Copy LAN URL", "کۆپیکردنی ناونیشانی تۆڕ");
            _miStart.Text = T("Turn Server ON", "داگیرساندنی سێرڤەر");
            _miStop.Text = T("Turn Server OFF", "کوژاندنەوەی سێرڤەر");
            _miRestart.Text = T("Restart Server", "ڕیستارتکردنی سێرڤەر");
            _miExitUiOnly.Text = T("Close Control Panel (Keep Server Running)", "داخستنی پانێڵ (سێرڤەر بمێنێتەوە کارا)");
            _miStopAndExit.Text = T("Stop Server && Exit", "وەستاندنی سێرڤەر و دەرچوون");
        }

        private void ApplyLanguage()
        {
            Text = T(AppConstants.ProductNameEn, AppConstants.ProductNameCkb);
            _lblTitle.Text = T("Contract Manager — LAN Server", "بەڕێوەبردنی گرێبەستەکان — سێرڤەری تۆڕ");
            _lblSubtitle.Text = T("Native Windows Server (Node.js + PostgreSQL)", "سێرڤەری ویندۆز (Node.js + PostgreSQL)");
            _btnLang.Text = IsKu ? "English" : "کوردی";

            _btnRestart.Text = T("Restart", "ڕیستارت");
            _btnOpenBrowser.Text = T("Open Web App", "کردنەوەی ئەپ");

            _tabLan.Text = T("LAN Status", "دۆخی تۆڕ");
            _tabSettings.Text = T("Settings", "ڕێکخستنەکان");
            _tabBackup.Text = T("Backup & Restore", "باکاپ و گەڕاندنەوە");
            _tabLogs.Text = T("Live Logs", "تۆمارەکان");

            _lblPrimaryUrlCaption.Text = T("Share this address with PCs on your network:", "ئەم ناونیشانە بدە بە کۆمپیوتەرەکانی ناو تۆڕەکەت:");
            _btnCopyUrl.Text = T("Copy URL", "کۆپی");
            _btnRefreshLan.Text = T("Refresh", "نوێکردنەوە");
            _lblAdaptersCaption.Text = T("Active Network Interfaces:", "کارتی تۆڕە کاراکان:");
            _grpQr.Text = T("Mobile / Tablet QR", "کۆدی QR بۆ مۆبایل");
            _lblQrHint.Text = T("Scan on office Wi-Fi", "سکان بکە لەسەر وایفای ئۆفیس");
            _grpHealth.Text = T("Server Readiness & Protection", "ئامادەباشی و پاراستنی سێرڤەر");
            _btnFixFw.Text = T("Fix Firewall", "چاککردنی فایەروۆڵ");
            _btnFixNetProf.Text = T("Set Private", "بیکە بە Private");
            _btnFixSleep.Text = T("Disable Sleep", "لابردنی خەو");

            _lblPort.Text = T("Server Port (TCP):", "پۆرتی سێرڤەر (TCP):");
            _lblPortHint.Text = T("Default: 8000 (or 80 for no port in URL)", "بنەڕەت: 8000 (یان 80 بەبێ پۆرت لە ناونیشان)");
            _grpDb.Text = T("PostgreSQL Database Mode", "دۆخی داتابەیسی PostgreSQL");
            _rbPortable.Text = T("Built-in Portable PostgreSQL 18 (Recommended — Zero Setup)", "پۆستگرێسی ناوخۆیی 18 (پێشنیارکراو — بەبێ دانان)");
            _rbExternal.Text = T("Existing / External PostgreSQL Server", "سێرڤەری PostgreSQL ی دەرەکی یان دانراو");
            _lblPgHost.Text = T("Host:", "هۆست:");
            _lblPgPort.Text = T("PG Port:", "پۆرتی PG:");
            _lblPgDb.Text = T("Database:", "داتابەیس:");
            _lblPgUser.Text = T("Username:", "بەکارهێنەر:");
            _lblPgPass.Text = T("Password:", "وشەی نهێنی:");
            _btnTestDb.Text = T("Test Connection", "تاقیکردنەوەی پەیوەندی");
            _chkAutoStart.Text = T("Start server automatically when Windows boots (no login required)", "سێرڤەر خۆکارانە دابگیرسێت لەگەڵ هەڵکردنی ویندۆز");
            _chkMinToTray.Text = T("Minimize to System Tray when clicking Close (X) — prevents accidental shutdown", "شاردنەوە لە ترای کاتێک (X) دادەگریت — بۆ ڕێگری لە کوژاندنەوەی هەڵە");
            _btnSaveSettings.Text = T("Save && Apply Settings", "پاشەکەوت و جێبەجێکردن");

            _lblBackupDesc.Text = T(
                "Create a full backup of your PostgreSQL database (database.dump) plus uploaded templates, fonts, assets, and contract archive. You can save backups to another drive or USB flash.",
                "باکاپێکی تەواو دروست بکە لە داتابەیسی PostgreSQL لەگەڵ قاڵب و فۆنت و فایلەکانت. دەتوانیت لەسەر فلاش یان هاردی تر پاشەکەوتی بکەیت.");
            _btnBackupNow.Text = T("Create Backup Now...", "دروستکردنی باکاپ...");
            _btnRestoreBackup.Text = T("Restore from Backup...", "گەڕاندنەوە لە باکاپ...");
            _btnOpenDataDir.Text = T("Open Data Folder", "کردنەوەی فۆڵدەری داتا");
            _btnOpenInstallDir.Text = T("Open Server Folder", "کردنەوەی فۆڵدەری سێرڤەر");

            _rbLogServer.Text = T("Server Log (server.log)", "تۆماری سێرڤەر (server.log)");
            _rbLogPg.Text = T("PostgreSQL Log (postgres.log)", "تۆماری پۆستگرێس (postgres.log)");
            _btnRefreshLog.Text = T("Refresh", "نوێکردنەوە");
            _btnClearLog.Text = T("Clear", "سڕینەوە");
            _btnOpenLogsDir.Text = T("Logs Folder", "فۆڵدەری تۆمار");

            UpdateTrayLabels();
        }

        private void UpdateDbInputsEnabled()
        {
            bool ext = _rbExternal.Checked;
            _txtPgHost.Enabled = ext;
            _txtPgDb.Enabled = ext;
            _txtPgUser.Enabled = ext;
            _txtPgPass.Enabled = ext;
            _numPgPort.Enabled = true;
            if (!ext && _numPgPort.Value == 5432) _numPgPort.Value = 5433;
            if (ext && _numPgPort.Value == 5433) _numPgPort.Value = 5432;
        }

        private static Button CreateFlatButton(Color bg, Color fg, int w, int h)
        {
            var b = new Button();
            b.FlatStyle = FlatStyle.Flat;
            b.FlatAppearance.BorderSize = 0;
            b.BackColor = bg;
            b.ForeColor = fg;
            b.Size = new Size(w, h);
            b.Cursor = Cursors.Hand;
            return b;
        }

        private void SetBusy(bool busy, string labelText)
        {
            _busy = busy;
            _btnTogglePower.Enabled = !busy;
            _btnRestart.Enabled = !busy;
            _btnSaveSettings.Enabled = !busy;
            _btnBackupNow.Enabled = !busy;
            _btnRestoreBackup.Enabled = !busy;
            if (busy && !string.IsNullOrEmpty(labelText))
            {
                _lblServerDot.ForeColor = Color.FromArgb(217, 119, 6);
                _lblServerState.Text = labelText;
            }
        }

        private void RefreshLiveStateAsync(bool includeHealth)
        {
            if (_busy) return;
            Task.Run(delegate
            {
                var status = _runtime.GetStatus(_cfg);
                SystemHealthInfo health = includeHealth ? NetworkDiagnostics.CheckSystemHealth(_cfg.Port) : null;
                if (IsDisposed) return;
                try
                {
                    BeginInvoke(new Action(delegate
                    {
                        if (IsDisposed) return;
                        _lastStatus = status;
                        if (health != null)
                        {
                            _lastHealth = health;
                            _chkAutoStart.Checked = health.AutoStartEnabled;
                        }
                        else
                        {
                            _lastHealth.Adapters = NetworkDiagnostics.GetLanAdapters();
                        }
                        UpdateStatusWidgets();
                        if (_tabs.SelectedTab == _tabLogs) RefreshLogText();
                    }));
                }
                catch { }
            });
        }

        private void UpdateStatusWidgets()
        {
            bool running = _lastStatus.ApiHealthy || _lastStatus.NodeRunning;
            if (!_busy)
            {
                if (_lastStatus.ApiHealthy)
                {
                    _lblServerDot.ForeColor = Color.FromArgb(22, 163, 74);
                    _lblServerState.Text = T("SERVER RUNNING", "سێرڤەر کارایە");
                    _btnTogglePower.Text = T("Turn Server OFF", "کوژاندنەوەی سێرڤەر");
                    _btnTogglePower.BackColor = Color.FromArgb(220, 38, 38);
                }
                else if (_lastStatus.NodeRunning)
                {
                    _lblServerDot.ForeColor = Color.FromArgb(217, 119, 6);
                    _lblServerState.Text = T("STARTING...", "لە کارپێکردندایە...");
                    _btnTogglePower.Text = T("Turn Server OFF", "کوژاندنەوەی سێرڤەر");
                    _btnTogglePower.BackColor = Color.FromArgb(220, 38, 38);
                }
                else
                {
                    _lblServerDot.ForeColor = Color.FromArgb(220, 38, 38);
                    _lblServerState.Text = T("SERVER STOPPED", "سێرڤەر وەستاوە");
                    _btnTogglePower.Text = T("Turn Server ON", "داگیرساندنی سێرڤەر");
                    _btnTogglePower.BackColor = Color.FromArgb(16, 130, 74);
                }
            }

            string pgMode = _cfg.IsPortableDb
                ? T("Built-in PostgreSQL 18", "پۆستگرێسی ناوخۆیی 18")
                : T("External PostgreSQL", "پۆستگرێسی دەرەکی");
            string pgStateText = _lastStatus.PostgresRunning
                ? T("Connected", "پەیوەستە")
                : T("Stopped / Offline", "وەستاوە / پچڕاوە");
            _lblPgState.Text = string.Format("{0} (:{1}) — {2}", pgMode, _cfg.PgPort, pgStateText);

            _miStart.Enabled = !running;
            _miStop.Enabled = running;
            _btnOpenBrowser.Enabled = _lastStatus.ApiHealthy;

            // LAN URL & Adapters
            string primaryUrl = NetworkDiagnostics.GetPrimaryUrl(_cfg.Port, _lastHealth.Adapters);
            _txtPrimaryUrl.Text = primaryUrl;

            _lstAdapters.Items.Clear();
            string suffix = _cfg.Port == 80 ? "" : (":" + _cfg.Port);
            bool hasDhcpOnly = true;
            foreach (var a in _lastHealth.Adapters)
            {
                if (!a.IsDhcp) hasDhcpOnly = false;
                string ipTag = a.IsDhcp ? "DHCP" : "Static";
                _lstAdapters.Items.Add(string.Format("[{0}] {1}  ->  http://{2}{3}  ({4})", a.Type, a.Name, a.IpAddress, suffix, ipTag));
            }
            _lstAdapters.Items.Add(string.Format("[Host]  http://{0}{1}", Environment.MachineName, suffix));
            _lstAdapters.Items.Add(string.Format("[Local] http://localhost{0}", suffix));

            // QR Code
            if (!string.Equals(_lastQrUrl, primaryUrl, StringComparison.Ordinal))
            {
                _lastQrUrl = primaryUrl;
                try
                {
                    var old = _picQr.Image;
                    _picQr.Image = QrCodeGenerator.RenderBitmap(primaryUrl, 170);
                    if (old != null) old.Dispose();
                }
                catch { }
            }

            // Health Guardrails
            if (_lastHealth.FirewallOpen)
            {
                _lblFwStatus.ForeColor = Color.FromArgb(21, 128, 61);
                _lblFwStatus.Text = string.Format(T("✓ Windows Firewall: Open on TCP port {0}", "✓ فایەروۆڵی ویندۆز: کراوەیە لەسەر پۆرتی {0}"), _cfg.Port);
                _btnFixFw.Visible = false;
            }
            else
            {
                _lblFwStatus.ForeColor = Color.FromArgb(185, 28, 28);
                _lblFwStatus.Text = string.Format(T("⚠ Windows Firewall: TCP port {0} is not allowed yet", "⚠ فایەروۆڵی ویندۆز: پۆرتی {0} هێشتا نەکراوەتەوە"), _cfg.Port);
                _btnFixFw.Visible = true;
            }

            bool isPublic = string.Equals(_lastHealth.NetworkCategory, "Public", StringComparison.OrdinalIgnoreCase);
            if (!isPublic)
            {
                _lblNetProfStatus.ForeColor = Color.FromArgb(21, 128, 61);
                _lblNetProfStatus.Text = string.Format(T("✓ Network Profile: {0} (LAN access allowed)", "✓ پڕۆفایلی تۆڕ: {0} (تۆڕی ناوخۆیی ڕێگەپێدراوە)"), _lastHealth.NetworkCategory);
                _btnFixNetProf.Visible = false;
            }
            else
            {
                _lblNetProfStatus.ForeColor = Color.FromArgb(180, 83, 9);
                _lblNetProfStatus.Text = T("⚠ Network Profile is PUBLIC — Windows may block other PCs!", "⚠ تۆڕەکە PUBLIC ە — لەوانەیە ویندۆز کۆمپیوتەرەکانی تر بلۆک بکات!");
                _btnFixNetProf.Visible = true;
            }

            if (_lastHealth.SleepMinutesAc == 0)
            {
                _lblSleepStatus.ForeColor = Color.FromArgb(21, 128, 61);
                _lblSleepStatus.Text = T("✓ Windows Sleep (Plugged In): Never", "✓ خەوتنی ویندۆز (لەسەر کارەبا): ناخەوێت");
                _btnFixSleep.Visible = false;
            }
            else if (_lastHealth.SleepMinutesAc > 0)
            {
                _lblSleepStatus.ForeColor = Color.FromArgb(180, 83, 9);
                _lblSleepStatus.Text = string.Format(T("⚠ PC sleeps after {0} min — staff will lose connection!", "⚠ کۆمپیوتەر دوای {0} خولەک دەخەوێت — تۆڕ دەپچڕێت!"), _lastHealth.SleepMinutesAc);
                _btnFixSleep.Visible = true;
            }
            else
            {
                _lblSleepStatus.ForeColor = Color.FromArgb(100, 116, 139);
                _lblSleepStatus.Text = T("• Windows Sleep: Check Power Settings", "• خەوتنی ویندۆز: ڕێکخستنی وزە بپشکنە");
                _btnFixSleep.Visible = true;
            }

            if (_lastHealth.Adapters.Count == 0)
            {
                _lblIpTypeStatus.ForeColor = Color.FromArgb(185, 28, 28);
                _lblIpTypeStatus.Text = T("⚠ No active Wi-Fi or Ethernet connection detected.", "⚠ هیچ پەیوەندییەکی Wi-Fi یان Ethernet نەدۆزرایەوە.");
            }
            else if (hasDhcpOnly)
            {
                _lblIpTypeStatus.ForeColor = Color.FromArgb(180, 83, 9);
                _lblIpTypeStatus.Text = T("⚠ IP Address is DHCP (Dynamic) — Tip: Reserve this IP in your router so the URL never changes.",
                    "⚠ ناونیشانی IP داینامیکە (DHCP) — پێشنیار: لە ڕاوتەرەکەت جێگیری بکە تا ناونیشانەکە نەگۆڕێت.");
            }
            else
            {
                _lblIpTypeStatus.ForeColor = Color.FromArgb(21, 128, 61);
                _lblIpTypeStatus.Text = T("✓ Static IP detected — LAN address stays permanent across reboots.", "✓ ناونیشانی IP جێگیرە (Static) — ناونیشانەکە هەمیشەییە.");
            }
        }

        private void ToggleServerPowerAsync()
        {
            bool currentlyOn = _lastStatus.ApiHealthy || _lastStatus.NodeRunning;
            SetBusy(true, currentlyOn ? T("Stopping server...", "وەستاندنی سێرڤەر...") : T("Starting server...", "کارپێکردنی سێرڤەر..."));
            Task.Run(delegate
            {
                string err = null;
                try
                {
                    if (currentlyOn) _runtime.StopAll(_cfg);
                    else _runtime.StartAll(_cfg);
                }
                catch (Exception ex) { err = ex.Message; }

                BeginInvoke(new Action(delegate
                {
                    SetBusy(false, null);
                    if (err != null)
                        MessageBox.Show(this, err, T("Server Action Failed", "کردارەکە سەرکەوتوو نەبوو"), MessageBoxButtons.OK, MessageBoxIcon.Error);
                    RefreshLiveStateAsync(true);
                }));
            });
        }

        private void RestartServerAsync()
        {
            SetBusy(true, T("Restarting server...", "ڕیستارتکردنی سێرڤەر..."));
            Task.Run(delegate
            {
                string err = null;
                try { _runtime.RestartAll(_cfg); }
                catch (Exception ex) { err = ex.Message; }

                BeginInvoke(new Action(delegate
                {
                    SetBusy(false, null);
                    if (err != null)
                        MessageBox.Show(this, err, T("Restart Failed", "ڕیستارت سەرکەوتوو نەبوو"), MessageBoxButtons.OK, MessageBoxIcon.Error);
                    RefreshLiveStateAsync(true);
                }));
            });
        }

        private void RunGuardrailFix(string kind)
        {
            SetBusy(true, T("Applying fix...", "جێبەجێکردنی چاککردن..."));
            Task.Run(delegate
            {
                string err = null;
                try
                {
                    if (kind == "firewall") NetworkDiagnostics.EnsureFirewallRule(_cfg.Port);
                    else if (kind == "network") NetworkDiagnostics.SwitchNetworkToPrivate();
                    else if (kind == "sleep") NetworkDiagnostics.DisableAcSleep();
                }
                catch (Exception ex) { err = ex.Message; }

                BeginInvoke(new Action(delegate
                {
                    SetBusy(false, null);
                    if (err != null)
                        MessageBox.Show(this, err, T("Error", "هەڵە"), MessageBoxButtons.OK, MessageBoxIcon.Error);
                    RefreshLiveStateAsync(true);
                }));
            });
        }

        private void TestDbConnectionAsync()
        {
            string host = _rbPortable.Checked ? "127.0.0.1" : _txtPgHost.Text.Trim();
            int port = (int)_numPgPort.Value;
            string db = _txtPgDb.Text.Trim();
            string user = _txtPgUser.Text.Trim();
            string pass = _txtPgPass.Text;

            _btnTestDb.Enabled = false;
            Task.Run(delegate
            {
                string result = _runtime.TestExternalPostgres(host, port, db, user, pass);
                BeginInvoke(new Action(delegate
                {
                    _btnTestDb.Enabled = true;
                    bool ok = result.StartsWith("OK:");
                    MessageBox.Show(this, result, T("PostgreSQL Test", "تاقیکردنەوەی PostgreSQL"),
                        MessageBoxButtons.OK, ok ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
                }));
            });
        }

        private void SaveSettingsAsync()
        {
            int newPort = (int)_numPort.Value;
            bool portChanged = newPort != _cfg.Port;
            _cfg.Port = newPort;
            _cfg.DbMode = _rbPortable.Checked ? "portable" : "external";
            _cfg.PgHost = _rbPortable.Checked ? "127.0.0.1" : _txtPgHost.Text.Trim();
            _cfg.PgPort = (int)_numPgPort.Value;
            _cfg.PgDb = _txtPgDb.Text.Trim();
            _cfg.PgUser = _txtPgUser.Text.Trim();
            _cfg.PgPassword = _txtPgPass.Text;
            _cfg.AutoStart = _chkAutoStart.Checked;
            _cfg.MinimizeToTray = _chkMinToTray.Checked;

            bool wasRunning = _lastStatus.ApiHealthy || _lastStatus.NodeRunning;
            SetBusy(true, T("Saving settings...", "پاشەکەوتکردنی ڕێکخستنەکان..."));
            Task.Run(delegate
            {
                string err = null;
                try
                {
                    _cfg.Save(_installDir);
                    if (portChanged || !_lastHealth.FirewallOpen)
                    {
                        NetworkDiagnostics.EnsureFirewallRule(_cfg.Port);
                    }
                    NetworkDiagnostics.SetAutoStart(_installDir, _cfg.AutoStart);
                    if (wasRunning)
                    {
                        _runtime.RestartAll(_cfg);
                    }
                }
                catch (Exception ex) { err = ex.Message; }

                BeginInvoke(new Action(delegate
                {
                    SetBusy(false, null);
                    if (err != null)
                        MessageBox.Show(this, err, T("Save Failed", "پاشەکەوت سەرکەوتوو نەبوو"), MessageBoxButtons.OK, MessageBoxIcon.Error);
                    else
                        MessageBox.Show(this, T("Settings saved and applied successfully.", "ڕێکخستنەکان بە سەرکەوتوویی پاشەکەوت و جێبەجێ کران."),
                            T("Saved", "پاشەکەوت کرا"), MessageBoxButtons.OK, MessageBoxIcon.Information);
                    RefreshLiveStateAsync(true);
                }));
            });
        }

        private void RunBackupAsync()
        {
            using (var dlg = new FolderBrowserDialog())
            {
                dlg.Description = T("Select folder where backup will be saved (e.g. D:\\Backups or USB drive)",
                    "فۆڵدەرێک هەڵبژێرە بۆ پاشەکەوتکردنی باکاپ (بۆ نموونە فلاش یان هاردی D)");
                if (dlg.ShowDialog(this) != DialogResult.OK) return;

                string targetDir = dlg.SelectedPath;
                SetBusy(true, T("Creating backup...", "دروستکردنی باکاپ..."));
                Task.Run(delegate
                {
                    string created = null;
                    string err = null;
                    try { created = _runtime.BackupAll(_cfg, targetDir); }
                    catch (Exception ex) { err = ex.Message; }

                    BeginInvoke(new Action(delegate
                    {
                        SetBusy(false, null);
                        if (err != null)
                        {
                            _lblBackupResult.ForeColor = Color.FromArgb(185, 28, 28);
                            _lblBackupResult.Text = err;
                            MessageBox.Show(this, err, T("Backup Failed", "باکاپ سەرکەوتوو نەبوو"), MessageBoxButtons.OK, MessageBoxIcon.Error);
                        }
                        else
                        {
                            _lblBackupResult.ForeColor = Color.FromArgb(21, 128, 61);
                            _lblBackupResult.Text = T("Backup saved to:\r\n", "باکاپ پاشەکەوت کرا لە:\r\n") + created;
                            try { Process.Start("explorer.exe", created); } catch { }
                        }
                        RefreshLiveStateAsync(false);
                    }));
                });
            }
        }

        private void RunRestoreAsync()
        {
            using (var dlg = new FolderBrowserDialog())
            {
                dlg.Description = T("Select a ContractServer_Backup_... folder containing database.dump",
                    "فۆڵدەری باکاپ هەڵبژێرە کە فایلی database.dump تێدایە");
                if (dlg.ShowDialog(this) != DialogResult.OK) return;

                var confirm = MessageBox.Show(this,
                    T("Restoring will overwrite the current database and files with the selected backup. Continue?",
                      "گەڕاندنەوەی باکاپ داتای ئێستا دەسڕێتەوە و داتای باکاپەکە دادەنێتەوە. بەردەوام بیت؟"),
                    T("Confirm Restore", "دڵنیاکردنەوەی گەڕاندنەوە"),
                    MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
                if (confirm != DialogResult.Yes) return;

                string folder = dlg.SelectedPath;
                SetBusy(true, T("Restoring backup...", "گەڕاندنەوەی باکاپ..."));
                Task.Run(delegate
                {
                    string err = null;
                    try { _runtime.RestoreAll(_cfg, folder); }
                    catch (Exception ex) { err = ex.Message; }

                    BeginInvoke(new Action(delegate
                    {
                        SetBusy(false, null);
                        if (err != null)
                        {
                            _lblBackupResult.ForeColor = Color.FromArgb(185, 28, 28);
                            _lblBackupResult.Text = err;
                            MessageBox.Show(this, err, T("Restore Failed", "گەڕاندنەوە سەرکەوتوو نەبوو"), MessageBoxButtons.OK, MessageBoxIcon.Error);
                        }
                        else
                        {
                            _lblBackupResult.ForeColor = Color.FromArgb(21, 128, 61);
                            _lblBackupResult.Text = T("Backup restored successfully!", "باکاپ بە سەرکەوتوویی گەڕێندرایەوە!");
                            MessageBox.Show(this, _lblBackupResult.Text, T("Restored", "گەڕێندرایەوە"), MessageBoxButtons.OK, MessageBoxIcon.Information);
                        }
                        RefreshLiveStateAsync(true);
                    }));
                });
            }
        }

        private void RefreshLogText()
        {
            string path = _rbLogPg.Checked ? _runtime.PostgresLogPath : _runtime.ServerLogPath;
            string content = ServerRuntime.ReadLogTail(path, 30000);
            if (_txtLogs.Text != content)
            {
                _txtLogs.Text = content;
                _txtLogs.SelectionStart = _txtLogs.TextLength;
                _txtLogs.ScrollToCaret();
            }
        }

        private void CopyPrimaryUrl()
        {
            if (string.IsNullOrWhiteSpace(_txtPrimaryUrl.Text)) return;
            try
            {
                Clipboard.SetText(_txtPrimaryUrl.Text);
                _trayIcon.ShowBalloonTip(2000, T("Copied", "کۆپی کرا"), _txtPrimaryUrl.Text, ToolTipIcon.Info);
            }
            catch { }
        }

        private void OpenInBrowser()
        {
            string url = string.IsNullOrWhiteSpace(_txtPrimaryUrl.Text)
                ? ("http://localhost" + (_cfg.Port == 80 ? "" : ":" + _cfg.Port))
                : _txtPrimaryUrl.Text;
            try { Process.Start(url); } catch { }
        }

        private void RestoreFromTray()
        {
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
            BringToFront();
        }

        private void OnFormClosingHandler(object sender, FormClosingEventArgs e)
        {
            if (!_allowExit && e.CloseReason == CloseReason.UserClosing && _cfg.MinimizeToTray)
            {
                e.Cancel = true;
                Hide();
                if (!_shownTrayBalloon)
                {
                    _shownTrayBalloon = true;
                    _trayIcon.ShowBalloonTip(3500,
                        T("Server Still Running", "سێرڤەر هێشتا کارایە"),
                        T("Control Panel minimized to the system tray. Right-click the tray icon to stop or exit.",
                          "پانێڵەکە لە ترای ویندۆز شاردرایەوە. کلیکی ڕاست بکە بۆ وەستاندن یان دەرچوون."),
                        ToolTipIcon.Info);
                }
                return;
            }
            if (_pollTimer != null) _pollTimer.Stop();
            if (_trayIcon != null) { _trayIcon.Visible = false; _trayIcon.Dispose(); }
        }
    }

    static class Program
    {
        private static int RunDaemon(string installDir)
        {
            var runtime = new ServerRuntime(installDir);
            var cfg = ServerConfig.Load(installDir);
            runtime.AppendLog("Daemon starting (Auto-Start on boot)...");

            // Wait up to 30s on cold boot for networking / external PostgreSQL if applicable
            for (int attempt = 0; attempt < 6; attempt++)
            {
                try
                {
                    runtime.StartAll(cfg);
                    break;
                }
                catch (Exception ex)
                {
                    runtime.AppendLog("Daemon startup attempt " + (attempt + 1) + " failed: " + ex.Message);
                    Thread.Sleep(5000);
                }
            }

            // Keep alive and monitor health every 20 seconds
            while (true)
            {
                Thread.Sleep(20000);
                try
                {
                    cfg = ServerConfig.Load(installDir);
                    if (cfg.IsPortableDb && !runtime.IsPostgresReady(cfg))
                    {
                        runtime.AppendLog("Daemon watchdog: restarting built-in PostgreSQL...");
                        runtime.StartPortablePostgres(cfg);
                    }
                    if (!runtime.IsNodeRunning())
                    {
                        runtime.AppendLog("Daemon watchdog: restarting Node.js server...");
                        runtime.StartNode(cfg);
                    }
                }
                catch (Exception ex)
                {
                    runtime.AppendLog("Daemon watchdog error: " + ex.Message);
                }
            }
        }

        [STAThread]
        static int Main(string[] args)
        {
            string installDir = Path.GetDirectoryName(Application.ExecutablePath);
            bool daemon = false;
            bool minimized = false;

            foreach (string a in args)
            {
                if (string.Equals(a, "--daemon", StringComparison.OrdinalIgnoreCase)) daemon = true;
                if (string.Equals(a, "--minimized", StringComparison.OrdinalIgnoreCase)) minimized = true;
            }

            if (daemon)
            {
                return RunDaemon(installDir);
            }

            bool createdNew;
            using (var mutex = new Mutex(true, "Global\\ContractManagerServerControl_UI_Mutex", out createdNew))
            {
                if (!createdNew)
                {
                    NativeWin32.PostMessage((IntPtr)NativeWin32.HWND_BROADCAST, NativeWin32.WM_SHOWME, IntPtr.Zero, IntPtr.Zero);
                    return 0;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new ServerControlForm(installDir, minimized));
                return 0;
            }
        }
    }
}
