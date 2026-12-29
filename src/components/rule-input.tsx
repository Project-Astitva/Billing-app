"use client";

import { useEffect, useId, useRef, useState } from "react";
import { InputText, type InputTextProps } from "primereact/inputtext";
import { INPUT_RULES, type InputRule, type InputRuleName } from "@/lib/input-rules";
import { cn } from "@/lib/utils";

type Props = Omit<InputTextProps, "value" | "defaultValue" | "onChange" | "keyfilter"> & {
  /** What the field accepts: see src/lib/input-rules.ts. */
  rule: InputRuleName;
  /** Starting text for a normal form field (sent with the form by its `name`). */
  defaultValue?: string | null;
  /** Or: the text kept in React state. */
  value?: string;
  /** Called with the cleaned text on every change (needed with `value`). */
  onValueChange?: (value: string) => void;
  /** No message under the field, only a red border (for tight spots like the bill lines). */
  compact?: boolean;
};

/**
 * A PrimeReact text input that only lets in what its rule allows (letters are dropped from a phone
 * number as they are typed or pasted) and says what is still wrong when the person leaves the field.
 * A field with a problem also stops the form from being sent, with the same message.
 */
export function RuleInput({
  rule: ruleName,
  defaultValue,
  value,
  onValueChange,
  compact = false,
  invalid,
  className,
  onBlur,
  ...rest
}: Props) {
  const rule: InputRule = INPUT_RULES[ruleName];
  const ref = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const messageId = useId();
  const controlled = value !== undefined;

  const problemOf = (text: string) => (text && rule.check ? rule.check(text) : null);

  /** Tell the browser too, so the form isn't sent while the field is wrong. */
  const flag = (el: HTMLInputElement, text: string) => {
    const found = problemOf(text);
    el.setCustomValidity(found ?? "");
    return found;
  };

  // A value that was already saved (or filled in from a screenshot) is checked straight away.
  // Filled-in text that is merely incomplete is only pointed out once the person leaves the field.
  const shown = controlled ? value : undefined;
  useEffect(() => {
    if (ref.current) flag(ref.current, ref.current.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check whenever the text changes from outside
  }, [shown]);

  return (
    <>
      <InputText
        ref={ref}
        {...rest}
        {...(controlled ? { value } : { defaultValue: rule.clean(defaultValue ?? "") })}
        inputMode={rest.inputMode ?? rule.inputMode}
        maxLength={rest.maxLength ?? rule.maxLength}
        autoComplete={rest.autoComplete ?? "off"}
        className={cn(className)}
        invalid={invalid || !!problem}
        aria-invalid={invalid || !!problem || undefined}
        aria-describedby={problem && !compact ? messageId : rest["aria-describedby"]}
        title={compact && problem ? problem : rest.title}
        onChange={(event) => {
          const el = event.currentTarget;
          const cleaned = rule.clean(el.value);
          if (!controlled && cleaned !== el.value) {
            // Put the cursor back where it was, minus the characters that were taken out.
            const caret = Math.max(0, (el.selectionStart ?? cleaned.length) - (el.value.length - cleaned.length));
            el.value = cleaned;
            if (el.type === "text" || el.type === "tel" || el.type === "password") el.setSelectionRange(caret, caret);
          }
          onValueChange?.(cleaned);
          const found = flag(el, cleaned);
          // While a message is showing, it goes away as soon as the text is right.
          if (problem && !found) setProblem(null);
          else if (problem) setProblem(found);
        }}
        onBlur={(event) => {
          setProblem(flag(event.currentTarget, event.currentTarget.value));
          onBlur?.(event);
        }}
        onInvalid={(event) => setProblem(event.currentTarget.validationMessage || null)}
      />
      {problem && !compact && (
        <p id={messageId} data-rule-error className="text-xs font-medium text-destructive">
          {problem}
        </p>
      )}
    </>
  );
}
