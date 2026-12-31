using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Contract Manager LAN Server Setup")]
[assembly: AssemblyDescription("Single-file offline installer for Contract Manager LAN Server (Node.js + PostgreSQL)")]
[assembly: AssemblyProduct("Contract Manager LAN Server")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace ContractManagerLan
{
    static class ShortcutHelper
    {
        public static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string description, string iconPath)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            object shell = Activator.CreateInstance(shellType);
            object sc = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
            Type scType = sc.GetType();
            scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { targetPath });
            scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workingDir });
            scType.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { description });
            if (!string.IsNullOrEmpty(iconPath))
                scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { iconPath + ",0" });
            scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        }
    }

    public class SetupWizardForm : Form
    {
        private bool _isKu = false;
        private int _step = 0; // 0=Welcome/Path, 1=Network/DB, 2=Installing, 3=Finish
        private string _installedPrimaryUrl = "";
        private string _installedDir = "";

        // Header
        private Panel _header;
        private Label _lblTitle;
        private Label _lblStepInfo;
        private Button _btnLang;

        // Pages
        private Panel _pageWelcome;
        private Panel _pageConfig;
        private Panel _pageProgress;
        private Panel _pageFinish;

        // Footer
        private Panel _footer;
        private Button _btnBack;
        private Button _btnNext;
        private Button _btnCancel;

        // Page 0 controls
        private Label _lblWelcomeHeading;
        private Label _lblWelcomeBody;
        private Label _lblInstallDir;
        private TextBox _txtInstallDir;
        private Button _btnBrowseDir;
        private CheckBox _chkDesktop;
        private CheckBox _chkStartMenu;
        private CheckBox _chkAutoStart;

        // Page 1 controls
        private Label _lblPort;
        private NumericUpDown _numPort;
        private Label _lblPortHint;
        private GroupBox _grpDb;
        private RadioButton _rbPortable;
        private RadioButton _rbExternal;
        private Label _lblPortableDesc;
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
        private CheckBox _chkCreateExtDb;
        private Label _lblPgAdminPass;
        private TextBox _txtPgAdminPass;

        // Page 2 controls
        private Label _lblProgStatus;
        private ProgressBar _progBar;
        private TextBox _txtProgLog;

        // Page 3 controls
        private Label _lblFinishHeading;
        private Label _lblFinishDesc;
        private TextBox _txtFinishUrl;
        private Button _btnFinishCopy;
        private Button _btnFinishOpen;
        private PictureBox _picFinishQr;
        private CheckBox _chkLaunchControl;

        private string T(string en, string ku) { return _isKu ? ku : en; }

        public SetupWizardForm()
        {
            InitializeUi();
            ApplyLanguage();
            ShowStep(0);
        }

        private void InitializeUi()
        {
            Text = "Contract Manager LAN Server Setup";
            Size = new Size(690, 540);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(248, 250, 252);
            Font = new Font("Segoe UI", 9.5f);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            // Header
            _header = new Panel();
            _header.Dock = DockStyle.Top;
            _header.Height = 72;
            _header.BackColor = Color.FromArgb(15, 76, 92);

            _lblTitle = new Label();
            _lblTitle.ForeColor = Color.White;
            _lblTitle.Font = new Font("Segoe UI", 13.5f, FontStyle.Bold);
            _lblTitle.AutoSize = true;
            _lblTitle.Location = new Point(20, 12);

            _lblStepInfo = new Label();
            _lblStepInfo.ForeColor = Color.FromArgb(203, 232, 238);
            _lblStepInfo.Font = new Font("Segoe UI", 9f);
            _lblStepInfo.AutoSize = true;
            _lblStepInfo.Location = new Point(22, 41);

            _btnLang = new Button();
            _btnLang.Size = new Size(96, 30);
            _btnLang.Location = new Point(564, 20);
            _btnLang.FlatStyle = FlatStyle.Flat;
            _btnLang.FlatAppearance.BorderColor = Color.FromArgb(148, 210, 224);
            _btnLang.BackColor = Color.FromArgb(22, 98, 117);
            _btnLang.ForeColor = Color.White;
            _btnLang.Font = new Font("Segoe UI", 9f, FontStyle.Bold);
            _btnLang.Cursor = Cursors.Hand;
            _btnLang.Click += delegate { _isKu = !_isKu; ApplyLanguage(); };

            _header.Controls.AddRange(new Control[] { _lblTitle, _lblStepInfo, _btnLang });

            // Footer
            _footer = new Panel();
            _footer.Dock = DockStyle.Bottom;
            _footer.Height = 60;
            _footer.BackColor = Color.White;

            var sep = new Panel();
            sep.Dock = DockStyle.Top;
            sep.Height = 1;
            sep.BackColor = Color.FromArgb(226, 232, 240);
            _footer.Controls.Add(sep);

            _btnBack = MakeBtn(Color.FromArgb(100, 116, 139), Color.White, 100, 34);
            _btnBack.Location = new Point(328, 13);
            _btnBack.Click += delegate { if (_step == 1) ShowStep(0); };

            _btnNext = MakeBtn(Color.FromArgb(15, 118, 110), Color.White, 125, 34);
            _btnNext.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _btnNext.Location = new Point(436, 13);
            _btnNext.Click += OnNextClicked;

            _btnCancel = MakeBtn(Color.FromArgb(226, 232, 240), Color.FromArgb(30, 41, 59), 96, 34);
            _btnCancel.Location = new Point(568, 13);
            _btnCancel.Click += delegate { Close(); };

            _footer.Controls.AddRange(new Control[] { _btnBack, _btnNext, _btnCancel });

            BuildWelcomePage();
            BuildConfigPage();
            BuildProgressPage();
            BuildFinishPage();

            Controls.Add(_pageWelcome);
            Controls.Add(_pageConfig);
            Controls.Add(_pageProgress);
            Controls.Add(_pageFinish);
            Controls.Add(_footer);
            Controls.Add(_header);
        }

        private void BuildWelcomePage()
        {
            _pageWelcome = new Panel();
            _pageWelcome.Dock = DockStyle.Fill;
            _pageWelcome.Padding = new Padding(24, 18, 24, 18);

            _lblWelcomeHeading = new Label();
            _lblWelcomeHeading.Font = new Font("Segoe UI", 12f, FontStyle.Bold);
            _lblWelcomeHeading.ForeColor = Color.FromArgb(15, 23, 42);
            _lblWelcomeHeading.Location = new Point(24, 18);
            _lblWelcomeHeading.Size = new Size(620, 28);

            _lblWelcomeBody = new Label();
            _lblWelcomeBody.ForeColor = Color.FromArgb(51, 65, 85);
            _lblWelcomeBody.Location = new Point(24, 52);
            _lblWelcomeBody.Size = new Size(620, 88);

            _lblInstallDir = new Label();
            _lblInstallDir.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _lblInstallDir.Location = new Point(24, 152);
            _lblInstallDir.AutoSize = true;

            _txtInstallDir = new TextBox();
            _txtInstallDir.RightToLeft = RightToLeft.No;
            _txtInstallDir.Location = new Point(24, 178);
            _txtInstallDir.Size = new Size(515, 26);
            _txtInstallDir.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "ContractManagerServer");

            _btnBrowseDir = MakeBtn(Color.FromArgb(71, 85, 105), Color.White, 95, 26);
            _btnBrowseDir.Location = new Point(548, 178);
            _btnBrowseDir.Click += delegate
            {
                using (var dlg = new FolderBrowserDialog())
                {
                    dlg.SelectedPath = _txtInstallDir.Text;
                    if (dlg.ShowDialog(this) == DialogResult.OK) _txtInstallDir.Text = dlg.SelectedPath;
                }
            };

            _chkDesktop = new CheckBox();
            _chkDesktop.AutoSize = true;
            _chkDesktop.Checked = true;
            _chkDesktop.Location = new Point(24, 224);

            _chkStartMenu = new CheckBox();
            _chkStartMenu.AutoSize = true;
            _chkStartMenu.Checked = true;
            _chkStartMenu.Location = new Point(24, 254);

            _chkAutoStart = new CheckBox();
            _chkAutoStart.AutoSize = true;
            _chkAutoStart.Checked = true;
            _chkAutoStart.Location = new Point(24, 284);

            _pageWelcome.Controls.AddRange(new Control[]
            {
                _lblWelcomeHeading, _lblWelcomeBody, _lblInstallDir, _txtInstallDir, _btnBrowseDir,
                _chkDesktop, _chkStartMenu, _chkAutoStart
            });
        }

        private void BuildConfigPage()
        {
            _pageConfig = new Panel();
            _pageConfig.Dock = DockStyle.Fill;

            _lblPort = new Label();
            _lblPort.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _lblPort.AutoSize = true;
            _lblPort.Location = new Point(24, 18);

            _numPort = new NumericUpDown();
            _numPort.Minimum = 1;
            _numPort.Maximum = 65535;
            _numPort.Value = 8000;
            _numPort.Location = new Point(170, 15);
            _numPort.Size = new Size(90, 26);

            _lblPortHint = new Label();
            _lblPortHint.ForeColor = Color.FromArgb(100, 116, 139);
            _lblPortHint.AutoSize = true;
            _lblPortHint.Location = new Point(272, 18);

            _grpDb = new GroupBox();
            _grpDb.Location = new Point(24, 52);
            _grpDb.Size = new Size(626, 294);

            _rbPortable = new RadioButton();
            _rbPortable.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _rbPortable.AutoSize = true;
            _rbPortable.Checked = true;
            _rbPortable.Location = new Point(16, 24);
            _rbPortable.CheckedChanged += delegate { ToggleDbModeFields(); };

            _lblPortableDesc = new Label();
            _lblPortableDesc.ForeColor = Color.FromArgb(71, 85, 105);
            _lblPortableDesc.Location = new Point(36, 48);
            _lblPortableDesc.Size = new Size(572, 34);

            _rbExternal = new RadioButton();
            _rbExternal.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _rbExternal.AutoSize = true;
            _rbExternal.Location = new Point(16, 90);
            _rbExternal.CheckedChanged += delegate { ToggleDbModeFields(); };

            _lblPgHost = new Label();
            _lblPgHost.AutoSize = true;
            _lblPgHost.Location = new Point(36, 124);
            _txtPgHost = new TextBox();
            _txtPgHost.RightToLeft = RightToLeft.No;
            _txtPgHost.Text = "127.0.0.1";
            _txtPgHost.Location = new Point(140, 120);
            _txtPgHost.Size = new Size(170, 25);

            _lblPgPort = new Label();
            _lblPgPort.AutoSize = true;
            _lblPgPort.Location = new Point(332, 124);
            _numPgPort = new NumericUpDown();
            _numPgPort.Minimum = 1;
            _numPgPort.Maximum = 65535;
            _numPgPort.Value = 5433;
            _numPgPort.Location = new Point(440, 120);
            _numPgPort.Size = new Size(85, 25);

            _lblPgDb = new Label();
            _lblPgDb.AutoSize = true;
            _lblPgDb.Location = new Point(36, 158);
            _txtPgDb = new TextBox();
            _txtPgDb.RightToLeft = RightToLeft.No;
            _txtPgDb.Text = "contracts";
            _txtPgDb.Location = new Point(140, 154);
            _txtPgDb.Size = new Size(170, 25);

            _lblPgUser = new Label();
            _lblPgUser.AutoSize = true;
            _lblPgUser.Location = new Point(332, 158);
            _txtPgUser = new TextBox();
            _txtPgUser.RightToLeft = RightToLeft.No;
            _txtPgUser.Text = "contracts_user";
            _txtPgUser.Location = new Point(440, 154);
            _txtPgUser.Size = new Size(165, 25);

            _lblPgPass = new Label();
            _lblPgPass.AutoSize = true;
            _lblPgPass.Location = new Point(36, 192);
            _txtPgPass = new TextBox();
            _txtPgPass.RightToLeft = RightToLeft.No;
            _txtPgPass.UseSystemPasswordChar = true;
            _txtPgPass.Location = new Point(140, 188);
            _txtPgPass.Size = new Size(170, 25);

            _chkCreateExtDb = new CheckBox();
            _chkCreateExtDb.AutoSize = true;
            _chkCreateExtDb.Checked = true;
            _chkCreateExtDb.Location = new Point(36, 224);
            _chkCreateExtDb.CheckedChanged += delegate { ToggleDbModeFields(); };

            _lblPgAdminPass = new Label();
            _lblPgAdminPass.AutoSize = true;
            _lblPgAdminPass.Location = new Point(54, 256);
            _txtPgAdminPass = new TextBox();
            _txtPgAdminPass.RightToLeft = RightToLeft.No;
            _txtPgAdminPass.UseSystemPasswordChar = true;
            _txtPgAdminPass.Location = new Point(280, 252);
            _txtPgAdminPass.Size = new Size(200, 25);

            _grpDb.Controls.AddRange(new Control[]
            {
                _rbPortable, _lblPortableDesc, _rbExternal,
                _lblPgHost, _txtPgHost, _lblPgPort, _numPgPort,
                _lblPgDb, _txtPgDb, _lblPgUser, _txtPgUser,
                _lblPgPass, _txtPgPass, _chkCreateExtDb, _lblPgAdminPass, _txtPgAdminPass
            });

            _pageConfig.Controls.AddRange(new Control[] { _lblPort, _numPort, _lblPortHint, _grpDb });
            ToggleDbModeFields();
        }

        private void BuildProgressPage()
        {
            _pageProgress = new Panel();
            _pageProgress.Dock = DockStyle.Fill;

            _lblProgStatus = new Label();
            _lblProgStatus.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
            _lblProgStatus.ForeColor = Color.FromArgb(15, 76, 92);
            _lblProgStatus.Location = new Point(24, 22);
            _lblProgStatus.Size = new Size(620, 26);

            _progBar = new ProgressBar();
            _progBar.Location = new Point(24, 56);
            _progBar.Size = new Size(626, 24);
            _progBar.Minimum = 0;
            _progBar.Maximum = 100;

            _txtProgLog = new TextBox();
            _txtProgLog.Multiline = true;
            _txtProgLog.ReadOnly = true;
            _txtProgLog.RightToLeft = RightToLeft.No;
            _txtProgLog.ScrollBars = ScrollBars.Vertical;
            _txtProgLog.Font = new Font("Consolas", 9f);
            _txtProgLog.BackColor = Color.FromArgb(15, 23, 42);
            _txtProgLog.ForeColor = Color.FromArgb(226, 232, 240);
            _txtProgLog.Location = new Point(24, 94);
            _txtProgLog.Size = new Size(626, 250);

            _pageProgress.Controls.AddRange(new Control[] { _lblProgStatus, _progBar, _txtProgLog });
        }

        private void BuildFinishPage()
        {
            _pageFinish = new Panel();
            _pageFinish.Dock = DockStyle.Fill;

            _lblFinishHeading = new Label();
            _lblFinishHeading.Font = new Font("Segoe UI", 13f, FontStyle.Bold);
            _lblFinishHeading.ForeColor = Color.FromArgb(21, 128, 61);
            _lblFinishHeading.Location = new Point(24, 20);
            _lblFinishHeading.Size = new Size(420, 30);

            _lblFinishDesc = new Label();
            _lblFinishDesc.ForeColor = Color.FromArgb(51, 65, 85);
            _lblFinishDesc.Location = new Point(24, 56);
            _lblFinishDesc.Size = new Size(420, 72);

            _txtFinishUrl = new TextBox();
            _txtFinishUrl.ReadOnly = true;
            _txtFinishUrl.RightToLeft = RightToLeft.No;
            _txtFinishUrl.Font = new Font("Consolas", 12f, FontStyle.Bold);
            _txtFinishUrl.ForeColor = Color.FromArgb(15, 76, 92);
            _txtFinishUrl.Location = new Point(24, 138);
            _txtFinishUrl.Size = new Size(415, 28);

            _btnFinishCopy = MakeBtn(Color.FromArgb(37, 99, 235), Color.White, 120, 32);
            _btnFinishCopy.Location = new Point(24, 178);
            _btnFinishCopy.Click += delegate
            {
                try { Clipboard.SetText(_txtFinishUrl.Text); } catch { }
            };

            _btnFinishOpen = MakeBtn(Color.FromArgb(15, 118, 110), Color.White, 150, 32);
            _btnFinishOpen.Location = new Point(154, 178);
            _btnFinishOpen.Click += delegate
            {
                try { Process.Start(_txtFinishUrl.Text); } catch { }
            };

            _picFinishQr = new PictureBox();
            _picFinishQr.SizeMode = PictureBoxSizeMode.Zoom;
            _picFinishQr.BackColor = Color.White;
            _picFinishQr.BorderStyle = BorderStyle.FixedSingle;
            _picFinishQr.Location = new Point(468, 36);
            _picFinishQr.Size = new Size(180, 180);

            _chkLaunchControl = new CheckBox();
            _chkLaunchControl.AutoSize = true;
            _chkLaunchControl.Checked = true;
            _chkLaunchControl.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            _chkLaunchControl.Location = new Point(24, 240);

            _pageFinish.Controls.AddRange(new Control[]
            {
                _lblFinishHeading, _lblFinishDesc, _txtFinishUrl, _btnFinishCopy, _btnFinishOpen, _picFinishQr, _chkLaunchControl
            });
        }

        private static Button MakeBtn(Color bg, Color fg, int w, int h)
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

        private void ToggleDbModeFields()
        {
            bool ext = _rbExternal.Checked;
            _txtPgHost.Enabled = ext;
            _txtPgDb.Enabled = ext;
            _txtPgUser.Enabled = ext;
            _txtPgPass.Enabled = ext;
            _chkCreateExtDb.Enabled = ext;
            _txtPgAdminPass.Enabled = ext && _chkCreateExtDb.Checked;
            if (!ext && _numPgPort.Value == 5432) _numPgPort.Value = 5433;
            if (ext && _numPgPort.Value == 5433) _numPgPort.Value = 5432;
        }

        private void ApplyLanguage()
        {
            Text = T("Contract Manager LAN Server — Setup", "دامەزراندنی سێرڤەری تۆڕی بەڕێوەبردنی گرێبەستەکان");
            _lblTitle.Text = T("Contract Manager LAN Server Setup", "دامەزراندنی سێرڤەری تۆڕی گرێبەستەکان");
            _btnLang.Text = _isKu ? "English" : "کوردی";

            _btnBack.Text = T("< Back", "< گەڕانەوە");
            _btnCancel.Text = T("Cancel", "هەڵوەشاندنەوە");

            _lblWelcomeHeading.Text = T("Turn this Windows PC into your Office Contract Server", "ئەم کۆمپیوتەرە بکە بە سێرڤەری ئۆفیسی گرێبەستەکان");
            _lblWelcomeBody.Text = T(
                "This self-contained installer includes Node.js 22, Portable PostgreSQL 18, the Contract Manager Web App, and a Server Control Panel with System Tray, LAN Status, QR code, Firewall setup, and 1-click Backups.\r\n\r\nNo other software or internet connection is required on this PC.",
                "ئەم دامەزرێنەرە خۆبەخۆ Node.js 22 و PostgreSQL 18 و ئەپی وێب و پانێڵی کۆنترۆڵی سێرڤەر لەگەڵ دۆخی تۆڕ و QR و فایەروۆڵ و باکاپ لەخۆدەگرێت.\r\n\r\nهیچ پڕۆگرامێکی تر یان ئینتەرنێت پێویست نییە لەسەر ئەم کۆمپیوتەرە.");
            _lblInstallDir.Text = T("Install Folder:", "فۆڵدەری دامەزراندن:");
            _btnBrowseDir.Text = T("Browse...", "گەڕان...");
            _chkDesktop.Text = T("Create Desktop shortcut for Server Control Panel", "دروستکردنی شۆرتکەت لەسەر دێسکتۆپ بۆ پانێڵی کۆنترۆڵ");
            _chkStartMenu.Text = T("Create Start Menu shortcut", "دروستکردنی شۆرتکەت لە Start Menu");
            _chkAutoStart.Text = T("Start server automatically when Windows boots (Recommended)", "سێرڤەر خۆکارانە دابگیرسێت لەگەڵ هەڵکردنی ویندۆز (پێشنیارکراو)");

            _lblPort.Text = T("Server Port (TCP):", "پۆرتی سێرڤەر (TCP):");
            _lblPortHint.Text = T("Default 8000 (use 80 to hide port in browser URL)", "بنەڕەت 8000 (یان 80 بەبێ پۆرت لە ناونیشان)");
            _grpDb.Text = T("PostgreSQL Database Setup", "ڕێکخستنی داتابەیسی PostgreSQL");
            _rbPortable.Text = T("Built-in Portable PostgreSQL 18 (Recommended — Zero Setup)", "پۆستگرێسی ناوخۆیی 18 (پێشنیارکراو — بەبێ دانان)");
            _lblPortableDesc.Text = T(
                "Runs an isolated PostgreSQL 18 instance inside the server folder on local port 5433 (no conflict with any existing PostgreSQL).",
                "پۆستگرێس 18 بە سەربەخۆیی لەناو فۆڵدەری سێرڤەر کارپێدەکات لەسەر پۆرتی 5433 (بێ کێشە لەگەڵ پۆستگرێسی تر).");
            _rbExternal.Text = T("Connect to Existing / External PostgreSQL Server", "پەیوەستبوون بە PostgreSQL ی دانراو یان دەرەکی");
            _lblPgHost.Text = T("Host:", "هۆست:");
            _lblPgPort.Text = T("PG Port:", "پۆرتی PG:");
            _lblPgDb.Text = T("Database:", "داتابەیس:");
            _lblPgUser.Text = T("App User:", "بەکارهێنەر:");
            _lblPgPass.Text = T("App Password:", "وشەی نهێنی:");
            _chkCreateExtDb.Text = T("Auto-create database & user using 'postgres' superuser password", "خۆکارانە داتابەیس و بەکارهێنەر دروست بکە بە وشەی نهێنی postgres");
            _lblPgAdminPass.Text = T("'postgres' Superuser Password:", "وشەی نهێنی بەڕێوەبەری postgres:");

            _lblFinishHeading.Text = T("Installation Complete — Server is LIVE!", "دامەزراندن تەواو بوو — سێرڤەر کارایە!");
            _lblFinishDesc.Text = T(
                "Other PCs, tablets, and phones on your office network can open this address in Chrome or Edge right now:",
                "کۆمپیوتەر و مۆبایلەکانی تری ناو تۆڕەکەت ئێستا دەتوانن ئەم ناونیشانە لە براوزەر بکەنەوە:");
            _btnFinishCopy.Text = T("Copy URL", "کۆپیکردن");
            _btnFinishOpen.Text = T("Open in Browser", "کردنەوە لە براوزەر");
            _chkLaunchControl.Text = T("Open Server Control Panel now", "کردنەوەی پانێڵی کۆنترۆڵی سێرڤەر ئێستا");

            UpdateStepChrome();
        }

        private void ShowStep(int step)
        {
            _step = step;
            _pageWelcome.Visible = (step == 0);
            _pageConfig.Visible = (step == 1);
            _pageProgress.Visible = (step == 2);
            _pageFinish.Visible = (step == 3);
            UpdateStepChrome();
        }

        private void UpdateStepChrome()
        {
            if (_step == 0)
            {
                _lblStepInfo.Text = T("Step 1 of 3 — Destination & Options", "هەنگاوی ١ لە ٣ — شوێن و هەڵبژاردنەکان");
                _btnBack.Visible = false;
                _btnNext.Visible = true;
                _btnNext.Enabled = true;
                _btnNext.Text = T("Next >", "دواتر >");
                _btnCancel.Enabled = true;
            }
            else if (_step == 1)
            {
                _lblStepInfo.Text = T("Step 2 of 3 — Network Port & PostgreSQL", "هەنگاوی ٢ لە ٣ — پۆرتی تۆڕ و PostgreSQL");
                _btnBack.Visible = true;
                _btnNext.Visible = true;
                _btnNext.Enabled = true;
                _btnNext.Text = T("Install Now", "دامەزراندن");
                _btnCancel.Enabled = true;
            }
            else if (_step == 2)
            {
                _lblStepInfo.Text = T("Step 3 of 3 — Installing & Starting Server...", "هەنگاوی ٣ لە ٣ — دامەزراندن و کارپێکردنی سێرڤەر...");
                _btnBack.Visible = false;
                _btnNext.Enabled = false;
                _btnCancel.Enabled = false;
            }
            else
            {
                _lblStepInfo.Text = T("Finished", "تەواو بوو");
                _btnBack.Visible = false;
                _btnNext.Visible = true;
                _btnNext.Enabled = true;
                _btnNext.Text = T("Finish", "کۆتایی");
                _btnCancel.Visible = false;
            }
        }

        private void OnNextClicked(object sender, EventArgs e)
        {
            if (_step == 0)
            {
                if (string.IsNullOrWhiteSpace(_txtInstallDir.Text))
                {
                    MessageBox.Show(this, T("Please select an installation folder.", "تکایە فۆڵدەری دامەزراندن هەڵبژێرە."), Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                ShowStep(1);
                return;
            }
            if (_step == 1)
            {
                if (_rbExternal.Checked)
                {
                    if (string.IsNullOrWhiteSpace(_txtPgHost.Text) || string.IsNullOrWhiteSpace(_txtPgDb.Text) || string.IsNullOrWhiteSpace(_txtPgUser.Text))
                    {
                        MessageBox.Show(this, T("Please fill in PostgreSQL Host, Database, and Username.", "تکایە هۆست و داتابەیس و بەکارهێنەری پۆستگرێس پڕ بکەرەوە."), Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                        return;
                    }
                }
                StartInstallAsync();
                return;
            }
            if (_step == 3)
            {
                if (_chkLaunchControl.Checked && !string.IsNullOrEmpty(_installedDir))
                {
                    string ctrlExe = Path.Combine(_installedDir, AppConstants.ControlExeName);
                    if (File.Exists(ctrlExe))
                    {
                        try { Process.Start(ctrlExe); } catch { }
                    }
                }
                Close();
            }
        }

        private void LogProg(int pct, string msg)
        {
            BeginInvoke(new Action(delegate
            {
                _progBar.Value = Math.Max(0, Math.Min(100, pct));
                _lblProgStatus.Text = msg;
                _txtProgLog.AppendText(string.Format("[{0:HH:mm:ss}] {1}\r\n", DateTime.Now, msg));
            }));
        }

        private void StartInstallAsync()
        {
            string installDir = Path.GetFullPath(_txtInstallDir.Text.Trim());
            int port = (int)_numPort.Value;
            bool isPortable = _rbPortable.Checked;
            string pgHost = isPortable ? "127.0.0.1" : _txtPgHost.Text.Trim();
            int pgPort = (int)_numPgPort.Value;
            string pgDb = isPortable ? "contracts" : _txtPgDb.Text.Trim();
            string pgUser = isPortable ? "contracts_user" : _txtPgUser.Text.Trim();
            string pgPass = _txtPgPass.Text;
            bool createExtDb = _chkCreateExtDb.Checked;
            string pgAdminPass = _txtPgAdminPass.Text;
            bool mkDesktop = _chkDesktop.Checked;
            bool mkStartMenu = _chkStartMenu.Checked;
            bool autoStart = _chkAutoStart.Checked;
            string lang = _isKu ? "ckb" : "en";

            ShowStep(2);

            Task.Run(delegate
            {
                string error = null;
                try
                {
                    var runtime = new ServerRuntime(installDir);

                    LogProg(5, "Checking for existing installation...");
                    bool isUpgrade = File.Exists(Path.Combine(installDir, "server.conf"));
                    ServerConfig cfg = isUpgrade ? ServerConfig.Load(installDir) : new ServerConfig();
                    if (isUpgrade)
                    {
                        LogProg(10, "Stopping previous server instance cleanly (keeping your data safe)...");
                        try { runtime.StopAll(cfg); } catch { }
                        foreach (var p in Process.GetProcessesByName("ContractManagerServerControl"))
                        {
                            try { if (!p.HasExited) { p.Kill(); p.WaitForExit(3000); } } catch { }
                        }
                    }

                    Directory.CreateDirectory(installDir);

                    LogProg(18, "Extracting server files (Node.js 22, PostgreSQL 18, Web App, Control Panel)...");
                    ExtractEmbeddedPayload(installDir);

                    LogProg(55, "Configuring permissions on data directory...");
                    runtime.GrantDataPermissions();

                    cfg.Language = lang;
                    cfg.Port = port;
                    cfg.DbMode = isPortable ? "portable" : "external";
                    cfg.PgHost = pgHost;
                    cfg.PgPort = pgPort;
                    cfg.PgDb = pgDb;
                    cfg.PgUser = pgUser;
                    if (!isPortable && !string.IsNullOrEmpty(pgPass))
                        cfg.PgPassword = pgPass;
                    cfg.AutoStart = autoStart;
                    cfg.EnsureSecrets();
                    cfg.Save(installDir);

                    if (isPortable)
                    {
                        LogProg(65, "Initializing & starting built-in PostgreSQL 18...");
                        runtime.EnsurePortableClusterInitialized(cfg, delegate(string m) { LogProg(70, m); });
                        runtime.StartPortablePostgres(cfg);
                        runtime.EnsurePortableDatabaseExists(cfg, delegate(string m) { LogProg(74, m); });
                    }
                    else
                    {
                        if (createExtDb)
                        {
                            LogProg(68, "Creating PostgreSQL database & user on " + pgHost + ":" + pgPort + "...");
                            runtime.CreateExternalDatabase(pgHost, pgPort, "postgres", pgAdminPass, cfg.PgDb, cfg.PgUser, cfg.PgPassword);
                        }
                        LogProg(74, "Verifying external PostgreSQL connection...");
                        string testRes = runtime.TestExternalPostgres(cfg.PgHost, cfg.PgPort, cfg.PgDb, cfg.PgUser, cfg.PgPassword);
                        if (!testRes.StartsWith("OK:")) throw new Exception(testRes);
                    }

                    LogProg(80, "Opening Windows Firewall (TCP port " + port + ")...");
                    NetworkDiagnostics.EnsureFirewallRule(port);

                    LogProg(85, autoStart ? "Registering Windows Startup Task..." : "Skipping Windows Startup Task...");
                    NetworkDiagnostics.SetAutoStart(installDir, autoStart);

                    LogProg(90, "Creating shortcuts and Add/Remove Programs entry...");
                    string ctrlExe = Path.Combine(installDir, AppConstants.ControlExeName);
                    string uninstExe = Path.Combine(installDir, AppConstants.UninstallExeName);
                    if (mkDesktop)
                    {
                        string desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory), AppConstants.ProductNameEn + ".lnk");
                        ShortcutHelper.CreateShortcut(desk, ctrlExe, installDir, AppConstants.ProductNameEn, ctrlExe);
                    }
                    if (mkStartMenu)
                    {
                        string sm = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms), AppConstants.ProductNameEn + ".lnk");
                        ShortcutHelper.CreateShortcut(sm, ctrlExe, installDir, AppConstants.ProductNameEn, ctrlExe);
                    }
                    RegisterUninstallEntry(installDir, ctrlExe, uninstExe);

                    LogProg(94, "Starting Contract Manager LAN Server...");
                    runtime.StartAll(cfg);

                    var adapters = NetworkDiagnostics.GetLanAdapters();
                    _installedPrimaryUrl = NetworkDiagnostics.GetPrimaryUrl(port, adapters);
                    _installedDir = installDir;
                    LogProg(100, "Server is LIVE at " + _installedPrimaryUrl);
                }
                catch (Exception ex)
                {
                    error = ex.Message;
                }

                BeginInvoke(new Action(delegate
                {
                    if (error != null)
                    {
                        _lblProgStatus.ForeColor = Color.FromArgb(185, 28, 28);
                        _lblProgStatus.Text = T("Installation Failed", "دامەزراندن سەرکەوتوو نەبوو");
                        _txtProgLog.AppendText("\r\nERROR: " + error + "\r\n");
                        _btnBack.Visible = true;
                        _btnCancel.Enabled = true;
                        MessageBox.Show(this, error, T("Installation Error", "هەڵەی دامەزراندن"), MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }
                    else
                    {
                        _txtFinishUrl.Text = _installedPrimaryUrl;
                        try { _picFinishQr.Image = QrCodeGenerator.RenderBitmap(_installedPrimaryUrl, 180); } catch { }
                        ShowStep(3);
                    }
                }));
            });
        }

        private void ExtractEmbeddedPayload(string installDir)
        {
            var asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream("payload.zip"))
            {
                if (stream == null) throw new Exception("Embedded payload.zip resource not found in installer.");
                using (var archive = new ZipArchive(stream, ZipArchiveMode.Read, false, System.Text.Encoding.UTF8))
                {
                    int total = Math.Max(1, archive.Entries.Count);
                    int idx = 0;
                    foreach (var entry in archive.Entries)
                    {
                        idx++;
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        string rel = entry.FullName.Replace('/', '\\').TrimStart('\\');
                        string destPath = Path.Combine(installDir, rel);
                        string parent = Path.GetDirectoryName(destPath);
                        if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                        entry.ExtractToFile(destPath, true);

                        if (idx % 120 == 0)
                        {
                            int pct = 18 + (int)((idx * 35.0) / total);
                            LogProg(pct, string.Format("Extracting files ({0}/{1})...", idx, total));
                        }
                    }
                }
            }
        }

        private static void RegisterUninstallEntry(string installDir, string iconExe, string uninstExe)
        {
            using (var key = Registry.LocalMachine.CreateSubKey(AppConstants.UninstallRegKey))
            {
                if (key == null) return;
                key.SetValue("DisplayName", AppConstants.ProductNameEn);
                key.SetValue("DisplayVersion", "1.0.0");
                key.SetValue("Publisher", "Garmian Health Directorate");
                key.SetValue("InstallLocation", installDir);
                key.SetValue("DisplayIcon", iconExe);
                key.SetValue("UninstallString", "\"" + uninstExe + "\"");
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }
    }

    static class SetupProgram
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupWizardForm());
        }
    }
}
