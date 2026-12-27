"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { evaluatePasswordStrength } from "@/lib/auth/validation";

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  error?: string | null;
  showStrength?: boolean;
  disabled?: boolean;
}

const STRENGTH_BAR_COLORS = [
  "bg-white/15",
  "bg-rose-500",
  "bg-amber-400",
  "bg-[#22D3EE]",
  "bg-emerald-400",
];

export function PasswordField({
  id,
  label,
  value,
  onChange,
  placeholder = "Enter password",
  autoComplete = "current-password",
  error,
  showStrength = false,
  disabled = false,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const strength = showStrength ? evaluatePasswordStrength(value) : null;

  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
      >
        {label}
      </label>

      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`w-full rounded-xl bg-[#171820] px-4 py-3 pr-11 text-sm text-[#F8FAFC] placeholder-[#A1A1AA]/60 ring-1 transition focus:outline-none focus:ring-2 ${
            error
              ? "ring-rose-500/70 focus:ring-rose-400"
              : "ring-white/12 focus:ring-[#8B5CF6]"
          }`}
        />

        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#A1A1AA] transition hover:bg-white/10 hover:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {showStrength && value.length > 0 && strength ? (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  strength.score >= step
                    ? STRENGTH_BAR_COLORS[strength.score]
                    : "bg-white/10"
                }`}
              />
            ))}
            <span className="ml-2 text-[11px] font-medium text-[#A1A1AA]">
              {strength.label}
            </span>
          </div>
          <p className="text-[11px] text-[#A1A1AA]">
            Use 8+ characters combining letters and numbers; symbols improve
            strength.
          </p>
        </div>
      ) : null}

      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
