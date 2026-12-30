/**
 * Login Page — Ultra Pro Max
 * Preserves exact input IDs, placeholders, heading, and button labels for E2E compatibility.
 * Adds leading icons, password visibility toggle, Caps Lock warning, and dev-only demo autofill.
 */
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, ArrowRight, Eye, EyeOff, Lock, Mail, Sparkles } from 'lucide-react';
import { loginSchema } from '@apiwatch/shared/schemas';
import { Button } from '../../components/ui/Button.jsx';
import { FormError } from '../../components/ui/FormError.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { ROUTES } from '../../constants/routes.js';
import { useAuth } from '../../hooks/useAuth.js';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextFields = {};
      for (const issue of parsed.error.errors) {
        const key = issue.path[0];
        if (key && !nextFields[key]) nextFields[key] = issue.message;
      }
      setFieldErrors(nextFields);
      return;
    }

    setIsSubmitting(true);
    try {
      await login(parsed.data.email, parsed.data.password);
      const rawRedirect = searchParams.get('redirect');
      const safeRedirect =
        rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
          ? rawRedirect
          : ROUTES.DASHBOARD;
      navigate(safeRedirect, { replace: true });
    } catch (err) {
      if (Array.isArray(err?.details)) {
        const nextFields = {};
        for (const d of err.details) {
          if (d.field && !nextFields[d.field]) nextFields[d.field] = d.message;
        }
        setFieldErrors(nextFields);
      }
      setError(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordKey = (e) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const fillDemo = () => {
    setEmail('demo@apiwatch.local');
    setPassword('DemoPassword!2026');
    setFieldErrors({});
    setError(null);
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <div className="inline-flex p-3 rounded-2xl bg-gradient-to-br from-orange-50 to-amber-50 dark:from-orange-500/15 dark:to-amber-500/10 text-orange-600 dark:text-orange-400 ring-1 ring-orange-200/70 dark:ring-orange-500/25 mb-3 shadow-xs">
          <Activity className="w-7 h-7" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
          Welcome back
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
          Sign in to your APIWatch reliability center
        </p>
      </div>

      <FormError error={error} />

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          id="email"
          label="Email Address"
          type="email"
          autoComplete="email"
          required
          leadingIcon={Mail}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="engineer@company.com"
          error={fieldErrors.email}
          disabled={isSubmitting}
        />

        <Input
          id="password"
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          required
          leadingIcon={Lock}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyUp={handlePasswordKey}
          onKeyDown={handlePasswordKey}
          placeholder="••••••••"
          error={fieldErrors.password}
          disabled={isSubmitting}
          hint={capsLockOn ? 'Caps Lock is on' : undefined}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="p-1.5 rounded-lg text-stone-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          }
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full justify-center"
          isLoading={isSubmitting}
        >
          {isSubmitting ? (
            'Signing In...'
          ) : (
            <>
              Sign In <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      {import.meta.env.DEV && (
        <button
          type="button"
          onClick={fillDemo}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold border border-dashed border-orange-300/80 dark:border-orange-500/35 bg-orange-50/70 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300 hover:bg-orange-100/80 dark:hover:bg-orange-500/20 transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          Use local demo credentials
        </button>
      )}

      <p className="text-center text-xs text-stone-500 dark:text-stone-400">
        Don&apos;t have an account?{' '}
        <Link
          to={ROUTES.REGISTER}
          className="text-orange-600 dark:text-orange-400 font-semibold hover:underline"
        >
          Create organization
        </Link>
      </p>
    </div>
  );
}

export default LoginPage;
