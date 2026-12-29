'use client';
import { useTranslations } from 'next-intl';
import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type RootProps = React.ComponentPropsWithoutRef<typeof Input>;
type InputType = RootProps['type'];

type FormInputProps = Omit<RootProps, 'type'> & {
  label: string;
  error?: string;
  type?: InputType;
};

export const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
  ({ label, error, type, ...props }, ref) => {
    const tUi = useTranslations('auth');
    const [showPassword, setShowPassword] = useState(false);
    const isPasswordField = type === 'password';
    const inputType: InputType | undefined = isPasswordField && showPassword ? 'text' : type;

    return (
      <div className="space-y-2">
        <label htmlFor={props.id} className="block text-sm font-medium text-foreground">
          {label}
        </label>
        <div className="relative">
          <Input
            {...props}
            type={inputType}
            ref={ref}
            inputSize="lg"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${props.id}-error` : undefined}
            className={isPasswordField ? 'h-12 pr-12' : 'h-12'}
          />
          {isPasswordField && (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-2 top-1/2 -translate-y-1/2"
              aria-label={showPassword ? tUi('m_e40123b4e7') : tUi('m_044b852f30')}
            >
              {showPassword ? (
                <EyeOff className="size-4 text-muted-foreground" />
              ) : (
                <Eye className="size-4 text-muted-foreground" />
              )}
            </Button>
          )}
        </div>
        {error && (
          <p
            id={`${props.id}-error`}
            className="flex items-center gap-1 text-sm font-medium text-destructive"
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
            {error}
          </p>
        )}
      </div>
    );
  },
);

FormInput.displayName = 'FormInput';
