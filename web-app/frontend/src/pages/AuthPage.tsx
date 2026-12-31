import { useState } from 'react';
import { Copy, Check, KeyRound, Moon, ShieldCheck, Sun } from 'lucide-react';
import { api } from '../api/client';
import type { AppStrings } from '../i18n/strings';
import type { UserDto } from '../types';

interface Props {
  needsFirstSetup: boolean;
  lang: 'ckb' | 'en';
  darkMode: boolean;
  onToggleLang: () => void;
  onToggleDarkMode: () => void;
  s: AppStrings;
  onAuthenticated: (user: UserDto) => void;
}

export function AuthPage({
  needsFirstSetup,
  lang,
  darkMode,
  onToggleLang,
  onToggleDarkMode,
  s,
  onAuthenticated,
}: Props) {
  const [mode, setMode] = useState<'login' | 'setup' | 'recovery'>(
    needsFirstSetup ? 'setup' : 'login'
  );
  const [username, setUsername] = useState(needsFirstSetup ? 'admin' : '');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState<{
    code: string;
    user: UserDto;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (mode === 'setup') {
      if (password.length < 4) {
        setError(s.passwordTooShort);
        return;
      }
      if (password !== confirmPassword) {
        setError(s.passwordMismatch);
        return;
      }
      setBusy(true);
      try {
        const res = await api.setupAdmin({ username, fullName, password });
        setIssuedRecovery({ code: res.recoveryCode, user: res.user });
      } catch (err) {
        setError(String(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'recovery') {
      if (password.length < 4) {
        setError(s.passwordTooShort);
        return;
      }
      setBusy(true);
      try {
        await api.resetWithRecovery({
          recoveryCode: recoveryCodeInput,
          username,
          newPassword: password,
        });
        setInfo(s.savedOk);
        setMode('login');
        setPassword('');
      } catch (err) {
        setError(String(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const res = await api.login({ username, password });
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'invalid_credentials') setError(s.invalidCredentials);
      else if (msg === 'account_disabled') setError(s.accountDisabled);
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  if (issuedRecovery) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl bg-white p-7 shadow-xl space-y-5 dark:border dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
            <KeyRound className="h-7 w-7" />
            <h2 className="text-lg font-bold">{s.recoveryCodeTitle}</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">{s.recoveryCodeWarning}</p>
          <div
            dir="ltr"
            className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 font-mono text-lg font-bold tracking-wider text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <span>{issuedRecovery.code}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(issuedRecovery.code);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="rounded-lg bg-white p-2 text-amber-700 shadow-xs hover:bg-amber-100 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="button"
            onClick={() => onAuthenticated(issuedRecovery.user)}
            className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer"
          >
            {s.loginButton}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-emerald-50/40 to-slate-100 p-4 dark:from-slate-950 dark:via-emerald-950/20 dark:to-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <img
              src="/app_logo.png"
              alt="Logo"
              className="h-11 w-11 rounded-xl border border-slate-200 bg-white object-contain p-1 dark:border-slate-700"
            />
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">{s.appTitle}</h1>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {s.onlineBadge}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? s.lightMode : s.darkMode}
              title={darkMode ? s.lightMode : s.darkMode}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-600" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              {lang === 'ckb' ? 'English' : 'کوردی'}
            </button>
          </div>
        </div>

        <div className="mb-5">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {mode === 'setup'
              ? s.firstSetupTitle
              : mode === 'recovery'
                ? s.resetWithCode
                : s.loginTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {mode === 'setup' ? s.firstSetupSubtitle : s.loginSubtitle}
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'recovery' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.recoveryCode}
              </label>
              <input
                type="text"
                dir="ltr"
                required
                placeholder="XXXX-XXXX-XXXX-XXXX"
                value={recoveryCodeInput}
                onChange={(e) => setRecoveryCodeInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {s.username}
            </label>
            <input
              type="text"
              dir="ltr"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {mode === 'setup' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.fullName}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {mode === 'recovery' ? s.newPassword : s.password}
            </label>
            <input
              type="password"
              dir="ltr"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {mode === 'setup' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {s.confirmPassword}
              </label>
              <input
                type="password"
                dir="ltr"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            {mode === 'setup'
              ? s.createAdminButton
              : mode === 'recovery'
                ? s.resetWithCode
                : s.loginButton}
          </button>
        </form>

        {!needsFirstSetup && (
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode(mode === 'recovery' ? 'login' : 'recovery');
              }}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
            >
              {mode === 'recovery' ? s.loginTitle : s.forgotPassword}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
