'use client';

import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyEmailButtonProps {
  email: string;
  label: string;
  copiedLabel: string;
  ariaLabel: string;
  compact?: boolean;
}

export function CopyEmailButton({
  email,
  label,
  copiedLabel,
  ariaLabel,
  compact = false,
}: CopyEmailButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    let ok = false;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(email);
        ok = true;
      } catch {
        ok = false;
      }
    }

    if (!ok && typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = email;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.insetInlineStart = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      document.body.removeChild(textarea);
    }

    if (!ok) {
      return;
    }

    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 2500);
  }

  return (
    <Button variant="secondary" className={`copy-email-btn${compact ? ' is-compact' : ''}${copied ? ' is-copied' : ''}`}
      type="button"
      onClick={handleCopy}
      aria-label={copied ? copiedLabel : ariaLabel.includes(label) ? ariaLabel : `${label} — ${ariaLabel}`}
      aria-live="polite"
    >
      {copied ? <Check size={compact ? 14 : 16} aria-hidden="true" /> : <Copy size={compact ? 14 : 16} aria-hidden="true" />}
      <span>{copied ? copiedLabel : label}</span>
    </Button>
  );
}
