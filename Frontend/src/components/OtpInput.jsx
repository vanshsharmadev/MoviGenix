import { useEffect, useRef } from "react";

export default function OtpInput({ value, onChange, disabled }) {
  const inputs = useRef([]);
  useEffect(() => { if (!disabled) inputs.current[Math.min(value.length, 5)]?.focus(); }, [disabled]);

  function enter(text, index) {
    const digits = text.replace(/\D/g, "");
    if (!digits) return;
    const start = digits.length >= 6 ? 0 : Math.min(index, value.length);
    const next = (value.slice(0, start) + digits + value.slice(start + digits.length)).slice(0, 6);
    onChange(next);
    inputs.current[Math.min(start + digits.length, 5)]?.focus();
  }

  return (
    <fieldset disabled={disabled}>
      <legend className="mb-3">SMS verification code</legend>
      <div className="otp-digits flex gap-2">
        {Array.from({ length: 6 }, (_, index) => (
          <input
            key={index}
            ref={node => { inputs.current[index] = node; }}
            aria-label={`Digit ${index + 1}`}
            value={value[index] || ""}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            pattern="[0-9]"
            required
            className="otp-digit min-w-0 w-full rounded-lg border border-white/20 bg-zinc-900 py-3 text-center text-xl font-semibold text-white focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400/30 disabled:opacity-60"
            onFocus={event => event.target.select()}
            onChange={event => {
              if (event.target.value) enter(event.target.value, index);
              else onChange(value.slice(0, index) + value.slice(index + 1));
            }}
            onPaste={event => {
              event.preventDefault();
              enter(event.clipboardData.getData("text"), index);
            }}
            onKeyDown={event => {
              if (event.key === "Backspace") {
                event.preventDefault();
                const target = value[index] ? index : Math.max(0, index - 1);
                onChange(value.slice(0, target) + value.slice(target + 1));
                inputs.current[target]?.focus();
              }
              if (event.key === "ArrowLeft") inputs.current[Math.max(0, index - 1)]?.focus();
              if (event.key === "ArrowRight") inputs.current[Math.min(5, index + 1)]?.focus();
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
