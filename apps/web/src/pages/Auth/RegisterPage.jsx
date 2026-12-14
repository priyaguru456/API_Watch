/**
 * Register Page
 * User account & organization registration form with shared Zod validation and inline field errors.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight } from 'lucide-react';
import { registerSchema } from '@apiwatch/shared/schemas';
import { Button } from '../../components/ui/Button.jsx';
import { FormError } from '../../components/ui/FormError.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { ROUTES } from '../../constants/routes.js';
import { useAuth } from '../../hooks/useAuth.js';

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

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
    <div className="space-y-6">
      <div className="text-center">
        <div className="inline-flex p-3 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 mb-3">
          <Activity className="w-8 h-8" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Create your account
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Set up your team workspace on APIWatch
        </p>
      </div>

      <FormError error={error} />

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <Input
          id="name"
          label="Your Name"
          required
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
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="jane@company.com"
          error={fieldErrors.email}
          disabled={isSubmitting}
        />
        <Input
          id="password"
          label="Password (min 8 characters)"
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
          className="w-full justify-center mt-2"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            'Creating Workspace...'
          ) : (
            <>
              Get Started <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="text-center text-xs text-slate-500">
        Already have an account?{' '}
        <Link to={ROUTES.LOGIN} className="text-indigo-600 font-semibold hover:underline">
          Sign In
        </Link>
      </p>
    </div>
  );
}

export default RegisterPage;
