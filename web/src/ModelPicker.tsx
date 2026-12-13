import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

const modelLabels: Record<string, string> = {
  "qwen3.8-flash": "Qwen3.8 Flash",
  "deepseek-v4.1-flash": "DeepSeek V4.1 Flash",
};

interface ModelPickerProps {
  models: string[];
  value: string;
  disabled: boolean;
  onChange: (model: string) => void;
}

export function ModelPicker({ models, value, disabled, onChange }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const expanded = open && !disabled;

  useEffect(() => {
    if (!expanded) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [expanded]);

  function closeAndFocus() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div className="model-control">
      <span id={`${id}-label`} className="field-label">生成模型</span>
      <div
        ref={pickerRef}
        className="model-picker"
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(event) => {
          if (expanded && event.key === "Escape") {
            event.preventDefault();
            closeAndFocus();
          }
        }}
      >
        <button
          ref={triggerRef}
          type="button"
          className="model-trigger"
          aria-expanded={expanded}
          aria-controls={`${id}-options`}
          aria-labelledby={`${id}-label ${id}-value`}
          disabled={disabled}
          onClick={() => setOpen(!expanded)}
        >
          <span id={`${id}-value`}>{modelLabels[value] ?? value}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <div id={`${id}-options`} className="model-options" hidden={!expanded}
          role="group" aria-labelledby={`${id}-label`}>
          {models.map((model) => (
            <button key={model} type="button" aria-pressed={model === value} onClick={() => {
              onChange(model);
              closeAndFocus();
            }}>
              <span>{modelLabels[model] ?? model}</span>
              {model === value && <Check size={15} aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
