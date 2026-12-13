import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Monitor,
  PhoneCall,
  Send,
  Share2,
  ShieldCheck,
  Smile,
  Trash2,
  User,
  Volume2,
} from 'lucide-react';
import { DESKTOP_WALLPAPER, getAvatarSrc } from '../utils/emoticons';
import { downloadVerifiedDesktopFile } from '../utils/downloadDesktop';
import { ClientOsInfo } from '../utils/platformGuard';
import { yahooSounds } from '../utils/yahooSounds';
import { isValidYahooEmail, normalizeYahooEmail } from '../utils/yahooValidation';

interface LoginScreenProps {
  onEnter: (payload: {
    handle: string;
    displayName: string;
    yahooEmail: string;
    password: string;
  }) => Promise<void>;
  loading: boolean;
  error: string | null;
  clientOs: ClientOsInfo;
}

export function LoginScreen({ onEnter, loading, error, clientOs }: LoginScreenProps) {
  const [authMode, setAuthMode] = useState<'login' | 'forgot'>('login');
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');

  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [yahooEmail, setYahooEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginSuccessMsg, setLoginSuccessMsg] = useState<string | null>(null);

  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotInfo, setForgotInfo] = useState<string | null>(null);

  const [testingSound, setTestingSound] = useState(false);
  const [downloadingTarget, setDownloadingTarget] = useState<'win' | 'linux' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const yahooEmailValid = isValidYahooEmail(yahooEmail);
  const showInvalidYahooHint = yahooEmail.trim().length > 0 && !yahooEmailValid;

  const handleDownloadClient = async (target: 'win' | 'linux' | 'uninstall') => {
    setDownloadError(null);
    setDownloadingTarget(target === 'uninstall' ? 'win' : target);
    const res =
      target === 'win'
        ? await downloadVerifiedDesktopFile(
            '/api/desktop-exe/win?v=4',
            'YRetro-Messenger-Setup.exe',
            'exe',
          )
        : target === 'uninstall'
          ? await downloadVerifiedDesktopFile(
              '/api/desktop-exe/uninstall?v=1',
              'YRetro-Messenger-Uninstall.exe',
              'exe',
            )
          : await downloadVerifiedDesktopFile(
              '/api/desktop-bundle/linux',
              'YRetro-Messenger-Linux.zip',
              'zip',
            );
    setDownloadingTarget(null);
    if (!res.ok) {
      setDownloadError(res.error);
    }
  };

  const handleUninstallDesktop = async () => {
    if (window.yretroDesktop?.uninstallApp) {
      await window.yretroDesktop.uninstallApp();
    } else {
      await handleDownloadClient('uninstall');
    }
  };

  const handleTestChime = () => {
    setTestingSound(true);
    yahooSounds.playMessageReceived();
    window.setTimeout(() => setTestingSound(false), 450);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginSuccessMsg(null);
    void onEnter({
      handle: handle.trim(),
      displayName: displayName.trim(),
      yahooEmail: normalizeYahooEmail(yahooEmail),
      password: password.trim(),
    });
  };

  const openForgotFlow = () => {
    setAuthMode('forgot');
    setForgotStep('request');
    setForgotError(null);
    setForgotInfo(null);
    setForgotEmail(yahooEmail.trim());
    setResetCode('');
    setNewPassword('');
  };

  const handleSendResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotInfo(null);

    const normalized = normalizeYahooEmail(forgotEmail);
    if (!isValidYahooEmail(normalized)) {
      setForgotError(
        'Introdu o adresă de email Yahoo validă (ex: nume@yahoo.com, @yahoo.ro, @ymail.com).',
      );
      return;
    }

    setForgotBusy(true);
    try {
      const resp = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          yahooEmail: normalized,
          handle: handle.trim() || undefined,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        setForgotError(data.error || 'Nu s-a putut trimite codul pe emailul Yahoo.');
        return;
      }
      setForgotInfo(
        data.message ||
          'Codul de resetare a fost trimis pe adresa ta Yahoo (verifică Inbox / Spam).',
      );
      setForgotStep('verify');
    } catch {
      setForgotError('Eroare de rețea la trimiterea codului.');
    } finally {
      setForgotBusy(false);
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotInfo(null);

    const normalized = normalizeYahooEmail(forgotEmail);
    if (!isValidYahooEmail(normalized)) {
      setForgotError('Introdu un email Yahoo valid.');
      return;
    }
    if (!/^\d{6}$/.test(resetCode.trim())) {
      setForgotError('Codul de verificare trebuie să aibă exact 6 cifre.');
      return;
    }
    if (newPassword.trim().length < 4) {
      setForgotError('Noua parolă trebuie să aibă cel puțin 4 caractere.');
      return;
    }

    setForgotBusy(true);
    try {
      const resp = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          yahooEmail: normalized,
          code: resetCode.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        handle?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        setForgotError(data.error || 'Nu s-a putut reseta parola.');
        return;
      }
      if (data.handle) {
        setHandle(data.handle);
      }
      setYahooEmail(normalized);
      setPassword('');
      setAuthMode('login');
      setLoginSuccessMsg(
        data.message || 'Parola a fost resetată cu succes! Te poți autentifica acum.',
      );
    } catch {
      setForgotError('Eroare de rețea la resetarea parolei.');
    } finally {
      setForgotBusy(false);
    }
  };

  const isWinHighlighted =
    clientOs.id === 'win7' || clientOs.id === 'win10' || clientOs.id === 'win11';
  const isLinuxHighlighted = clientOs.id === 'linux';

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-4 relative overflow-y-auto"
      style={{
        backgroundImage: `url(${DESKTOP_WALLPAPER})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="absolute inset-0 bg-[#1a0d2e]/45 backdrop-blur-[2px]" />

      <div className="relative z-10 w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 yim-window rounded-lg overflow-hidden my-4">
        {/* Left Classic Sign-In / Password Recovery Window */}
        <div className="md:col-span-5 bg-[#f7f5fb] border-b md:border-b-0 md:border-r border-[#d1c9e0] flex flex-col">
          <div className="yim-titlebar px-4 py-2.5 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-base tracking-tight">Y!</span>
              <span className="font-display font-semibold text-sm">Retro Messenger</span>
            </div>
            <span className="text-[11px] text-purple-200 font-medium">2006 Edition</span>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-center space-y-4">
            <div className="flex flex-col items-center text-center space-y-2">
              <img
                src={getAvatarSrc('smiley')}
                alt="Retro Messenger Smiley"
                referrerPolicy="no-referrer"
                className="w-18 h-18 rounded-xl border-2 border-[#6a21a8] shadow-md object-cover bg-purple-100"
              />
              <h1 className="font-display font-bold text-lg text-[#3b0f63] text-balance">
                {authMode === 'login'
                  ? 'Intră cu ID-ul și emailul tău Yahoo'
                  : 'Recuperare parolă prin email Yahoo'}
              </h1>
              <p className="text-xs text-slate-600 max-w-xs leading-relaxed">
                {authMode === 'login'
                  ? 'Introdu un email Yahoo valid pentru recuperarea parolei și alege o parolă.'
                  : 'Primește un cod de verificare pe adresa ta Yahoo pentru a seta o parolă nouă.'}
              </p>
            </div>

            {authMode === 'login' ? (
              <>
                {loginSuccessMsg && (
                  <div className="w-full rounded-md bg-emerald-50 border border-emerald-300 px-3 py-2 text-xs text-emerald-800 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{loginSuccessMsg}</span>
                  </div>
                )}

                {error && (
                  <div className="w-full rounded-md bg-rose-50 border border-rose-300 px-3 py-2 text-xs text-rose-800 text-left">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-2.5">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      ID Utilizator * (ales de tine)
                    </label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={32}
                        value={handle}
                        onChange={(e) => setHandle(e.target.value)}
                        placeholder="ex: alex_2006"
                        className="w-full pl-8 pr-3 py-2 text-sm bg-white border border-[#c2bad4] rounded focus:outline-none focus:border-[#5e1b96]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Email Yahoo valid * (pentru recuperare parolă)
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={yahooEmail}
                        onChange={(e) => setYahooEmail(e.target.value)}
                        placeholder="ex: alex_2006@yahoo.com"
                        className={`w-full pl-8 pr-3 py-2 text-sm bg-white border rounded focus:outline-none ${
                          showInvalidYahooHint
                            ? 'border-rose-400 focus:border-rose-500'
                            : 'border-[#c2bad4] focus:border-[#5e1b96]'
                        }`}
                      />
                    </div>
                    {showInvalidYahooHint && (
                      <p className="text-[11px] text-rose-700">
                        Folosește o adresă Yahoo validă (@yahoo.com, @yahoo.ro, @ymail.com, @rocketmail.com).
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Nume afișat (opțional)
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="ex: Alex Popescu"
                      className="w-full px-3 py-1.5 text-sm bg-white border border-[#c2bad4] rounded focus:outline-none focus:border-[#5e1b96]"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Parolă * (minim 4 caractere)
                      </label>
                      <button
                        type="button"
                        onClick={openForgotFlow}
                        className="text-[11px] font-semibold text-[#5e1b96] hover:underline cursor-pointer"
                      >
                        Ai uitat parola?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={4}
                        maxLength={64}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Introdu parola contului"
                        className="w-full pl-8 pr-9 py-2 text-sm bg-white border border-[#c2bad4] rounded focus:outline-none focus:border-[#5e1b96]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ascunde parola' : 'Arată parola'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !handle.trim() || !yahooEmailValid || password.trim().length < 4}
                    className="w-full py-2.5 px-4 rounded-md bg-[#5e1b96] hover:bg-[#4b1479] disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <span>{loading ? 'Se conectează...' : 'Intră în Retro Messenger'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={openForgotFlow}
                    className="w-full py-1.5 px-3 rounded-md border border-[#cfc5e3] bg-white hover:bg-purple-50 text-[#451770] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>Ai uitat parola? Trimite cod pe Yahoo</span>
                  </button>
                </form>
              </>
            ) : (
              <div className="space-y-3">
                {forgotError && (
                  <div className="w-full rounded-md bg-rose-50 border border-rose-300 px-3 py-2 text-xs text-rose-800 text-left">
                    {forgotError}
                  </div>
                )}

                {forgotInfo && (
                  <div className="w-full rounded-md bg-emerald-50 border border-emerald-300 px-3 py-2 text-xs text-emerald-800 text-left">
                    {forgotInfo}
                  </div>
                )}

                {forgotStep === 'request' ? (
                  <form onSubmit={(e) => void handleSendResetCode(e)} className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Email Yahoo asociat contului
                      </label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="ex: alex_2006@yahoo.com"
                          className="w-full pl-8 pr-3 py-2 text-sm bg-white border border-[#c2bad4] rounded focus:outline-none focus:border-[#5e1b96]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={forgotBusy || !isValidYahooEmail(forgotEmail)}
                      className="w-full py-2.5 px-4 rounded-md bg-[#5e1b96] hover:bg-[#4b1479] disabled:opacity-60 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>{forgotBusy ? 'Se trimite codul...' : 'Trimite cod pe emailul Yahoo'}</span>
                    </button>

                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotError(null);
                          setForgotStep('verify');
                        }}
                        className="font-semibold text-[#5e1b96] hover:underline cursor-pointer"
                      >
                        Am deja un cod de 6 cifre
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthMode('login')}
                        className="text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Înapoi</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={(e) => void handleConfirmResetPassword(e)} className="space-y-2.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">Email Yahoo</label>
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="ex: alex_2006@yahoo.com"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#c2bad4] rounded focus:outline-none focus:border-[#5e1b96]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Cod primit pe Yahoo (6 cifre)
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={6}
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="ex: 482910"
                        className="w-full px-3 py-2 text-sm font-mono tracking-widest bg-white border border-[#c2bad4] rounded focus:outline-none focus:border-[#5e1b96]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Parolă nouă (minim 4 caractere)
                      </label>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          required
                          minLength={4}
                          maxLength={64}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Introdu noua parolă"
                          className="w-full pl-8 pr-9 py-2 text-sm bg-white border border-[#c2bad4] rounded focus:outline-none focus:border-[#5e1b96]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          aria-label={showNewPassword ? 'Ascunde parola' : 'Arată parola'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={
                        forgotBusy ||
                        !isValidYahooEmail(forgotEmail) ||
                        resetCode.trim().length !== 6 ||
                        newPassword.trim().length < 4
                      }
                      className="w-full py-2.5 px-4 rounded-md bg-[#5e1b96] hover:bg-[#4b1479] disabled:opacity-60 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer"
                    >
                      {forgotBusy ? 'Se resetează...' : 'Confirmă codul și schimbă parola'}
                    </button>

                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotError(null);
                          setForgotStep('request');
                        }}
                        className="font-semibold text-[#5e1b96] hover:underline cursor-pointer"
                      >
                        Retrimite cod
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthMode('login')}
                        className="text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Înapoi la conectare</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleTestChime}
                className="yim-toolbar-btn px-3.5 py-1.5 rounded-md text-xs font-medium text-slate-700 flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Volume2 className={`w-3.5 h-3.5 text-[#5e1b96] ${testingSound ? 'scale-110' : ''}`} />
                <span>Testează sunetul clasic</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Feature Showcase + Direct Desktop Download Section */}
        <div className="md:col-span-7 bg-white p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#5e1b96] tracking-wide">
              Mesagerie · Apeluri · Partajare · Desktop Nativ
            </p>
            <h2 className="font-display font-bold text-2xl text-slate-900 text-balance">
              Experiența retro de mesaje și apeluri, cu recuperare pe Yahoo Mail
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Conectare rapidă cu ID-ul tău, email Yahoo valid pentru recuperarea parolei prin cod, sunete clasice și client desktop dedicat.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-md border border-slate-200 bg-[#faf9fc] space-y-1">
              <div className="flex items-center gap-2 text-[#5e1b96] font-display font-semibold text-xs">
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Mesaje & BUZZ! clasic</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Emoticoane retro, sunete la intrare/ieșire și BUZZ! care zguduie fereastra.
              </p>
            </div>

            <div className="p-3 rounded-md border border-slate-200 bg-[#faf9fc] space-y-1">
              <div className="flex items-center gap-2 text-[#5e1b96] font-display font-semibold text-xs">
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span>Apeluri vocale & video</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Apeluri audio și video peer-to-peer cu sonerie retro și control rapid.
              </p>
            </div>

            <div className="p-3 rounded-md border border-slate-200 bg-[#faf9fc] space-y-1">
              <div className="flex items-center gap-2 text-[#5e1b96] font-display font-semibold text-xs">
                <Share2 className="w-4 h-4 shrink-0" />
                <span>Partajare ecran & fișiere</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Partajează ecranul live în apel, trimite fișiere sau linkuri instant.
              </p>
            </div>

            <div className="p-3 rounded-md border border-slate-200 bg-[#faf9fc] space-y-1">
              <div className="flex items-center gap-2 text-[#5e1b96] font-display font-semibold text-xs">
                <Smile className="w-4 h-4 shrink-0" />
                <span>Contacte & Stare custom</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Liste pe grupuri (Favoriți, Prieteni, Familie, Colegi) și status personalizat.
              </p>
            </div>
          </div>

          {/* Direct Download Box Always Visible */}
          <div className="p-4 rounded-lg border-2 border-[#d1c1eb] bg-[#f7f3fc] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#5e1b96]" />
                <span className="font-display font-bold text-sm text-[#3b0f63]">
                  Descarcă aplicația nativă Desktop
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700">
                {clientOs.supported ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                )}
                <span>{clientOs.label}</span>
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Rulează nativ strict pe <strong>Windows 7 SP1</strong>, <strong>Windows 10</strong>, <strong>Windows 11</strong> (executabil direct <code>.exe</code>) și <strong>Linux</strong> (<code>.zip</code>).
            </p>

            {downloadError && (
              <div className="rounded bg-rose-50 border border-rose-300 px-2.5 py-1.5 text-[11px] text-rose-800">
                {downloadError}
              </div>
            )}

            {!clientOs.isDesktopClient ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingTarget !== null}
                    onClick={() => void handleDownloadClient('win')}
                    className={`py-2.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                      isWinHighlighted
                        ? 'bg-[#5e1b96] hover:bg-[#4b1479] text-white'
                        : 'bg-white hover:bg-purple-50 text-[#451770] border border-[#b9a5dc]'
                    }`}
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      {downloadingTarget === 'win'
                        ? 'Se descarcă (.exe)...'
                        : 'Descarcă Windows (.exe)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={downloadingTarget !== null}
                    onClick={() => void handleDownloadClient('linux')}
                    className={`py-2.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                      isLinuxHighlighted
                        ? 'bg-slate-900 hover:bg-slate-800 text-white'
                        : 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300'
                    }`}
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      {downloadingTarget === 'linux'
                        ? 'Se descarcă (.zip)...'
                        : 'Descarcă Linux (.zip)'}
                    </span>
                  </button>
                </div>
                <button
                  type="button"
                  disabled={downloadingTarget !== null}
                  onClick={() => void handleDownloadClient('uninstall')}
                  className="w-full py-1.5 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Dezinstalează din Windows (.exe)</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-700">
                  Rulezi deja versiunea nativă Desktop!
                </p>
                <button
                  type="button"
                  onClick={() => void handleUninstallDesktop()}
                  className="py-1.5 px-3 rounded-md text-xs font-semibold flex items-center gap-1.5 text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Dezinstalează aplicația</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
