/**
 * Register Page — Ultra Pro Max
 * User account & organization registration with shared Zod validation, password toggle,
 * strength indicator, and crisp inline field errors.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, Building2, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { registerSchema } from '@apiwatch/shared/schemas';
import { Button } from '../../components/ui/Button.jsx';
import { FormError } from '../../components/ui/FormError.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { ROUTES } from '../../constants/routes.js';
import { useAuth } from '../../hooks/useAuth.js';

function getPasswordStrength(pw) {
  if (!pw) return { score: 0, label: '', color: '' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;
  const map = [
    { label: 'Weak', color: 'bg-red-500' },
    { label: 'Fair', color: 'bg-amber-500' },
    { label: 'Good', color: 'bg-orange-500' },
    { label: 'Strong', color: 'bg-emerald-500' },
  ];
  return { score, ...map[Math.max(0, score - 1)] };
}

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const payload = {
      name: name.trim() || undefined,
      email,
      password,
      organizationName: organizationName.trim() || `${name.trim() || 'Engineering'}'s Org`,
    };

    const parsed = registerSchema.safeParse(payload);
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
      await register(parsed.data);
      navigate(ROUTES.DASHBOARD, { replace: true });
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
    <div className="space-y-5">
      <div className="text-center">
        <div className="inline-flex p-3 rounded-2xl bg-gradient-to-br from-orange-50 to-amber-50 dark:from-orange-500/15 dark:to-amber-500/10 text-orange-600 dark:text-orange-400 ring-1 ring-orange-200/70 dark:ring-orange-500/25 mb-3 shadow-xs">
          <Activity className="w-7 h-7" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
          Create your account
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
          Set up your team workspace on APIWatch
        </p>
      </div>

      <FormError error={error} />

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <Input
          id="name"
          label="Your Name"
          required
          leadingIcon={User}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Jane Doe"
          error={fieldErrors.name}
          disabled={isSubmitting}
        />
        <Input
          id="organizationName"
          label="Organization Name"
          required
          leadingIcon={Building2}
          value={organizationName}
          onChange={(e) => setOrganizationName(e.target.value)}
          placeholder="Acme Observability"
          error={fieldErrors.organizationName}
          disabled={isSubmitting}
        />
        <Input
          id="email"
          label="Work Email"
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
        <div className="space-y-1.5">
          <Input
            id="password"
            label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            leadingIcon={Lock}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            error={fieldErrors.password}
            disabled={isSubmitting}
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
          {password && (
            <div className="flex items-center gap-2 pt-0.5">
              <div className="flex-1 flex gap-1 h-1">
                {[1, 2, 3, 4].map((level) => (
                  <div
                    key={level}
                    className={`flex-1 rounded-full transition-colors ${
                      strength.score >= level ? strength.color : 'bg-stone-200 dark:bg-stone-700'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[10px] font-semibold text-stone-500 dark:text-stone-400">
                {strength.label}
              </span>
            </div>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full justify-center mt-2"
          isLoading={isSubmitting}
        >
          {isSubmitting ? (
            'Creating Workspace...'
          ) : (
            <>
              Create Workspace <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="text-center text-xs text-stone-500 dark:text-stone-400">
        Already have an account?{' '}
        <Link
          to={ROUTES.LOGIN}
          className="text-orange-600 dark:text-orange-400 font-semibold hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default RegisterPage;
