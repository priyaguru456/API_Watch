/**
 * Login Page
 * User sign-in form with shared Zod validation, inline field errors, and redirect support.
 */
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, ArrowRight } from 'lucide-react';
import { loginSchema } from '@apiwatch/shared/schemas';
import { Button } from '../../components/ui/Button.jsx';
import { FormError } from '../../components/ui/FormError.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { ROUTES } from '../../constants/routes.js';
import { useAuth } from '../../hooks/useAuth.js';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  return (
    <div className="space-y-6">
      <div className="text-center">
        <div className="inline-flex p-3 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 mb-3">
          <Activity className="w-8 h-8" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Welcome back
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Sign in to your APIWatch reliability center
        </p>
      </div>

      <FormError error={error} />

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          id="email"
          label="Email Address"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="engineer@company.com"
          error={fieldErrors.email}
          disabled={isSubmitting}
        />

        <Input
          id="password"
          label="Password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          error={fieldErrors.password}
          disabled={isSubmitting}
        />

        <Button
          type="submit"
          variant="primary"
          className="w-full justify-center"
          disabled={isSubmitting}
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

      <p className="text-center text-xs text-slate-500">
        Don&apos;t have an account?{' '}
        <Link to={ROUTES.REGISTER} className="text-indigo-600 font-semibold hover:underline">
          Create organization
        </Link>
      </p>
    </div>
  );
}

export default LoginPage;
