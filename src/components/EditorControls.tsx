import { useId } from "react";

export function Slider({ label, value, min = 0, max = 100, suffix = "", onChange, defaultValue }: {
  label: string; value: number; min?: number; max?: number; suffix?: string;
  onChange: (value: number) => void; defaultValue?: number;
}) {
  const id = useId();
  return (
    <div className="setting-slider">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <span className="slider-number"><input aria-label={`${label}数值`} type="number" min={min} max={max} value={value}
        onChange={(event) => { if (event.target.value !== "") onChange(Math.min(max, Math.max(min, Number(event.target.value)))); }} /><span aria-hidden="true">{suffix.trim()}</span></span>
      <button className="reset-control" type="button" title={`重置${label}`} aria-label={`重置${label}`} onClick={() => onChange(defaultValue ?? Math.min(max, Math.max(min, 0)))}>↺</button>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  return <div className="segmented-control">{options.map((option) => <button key={option.value} aria-pressed={value === option.value} className={value === option.value ? "selected" : ""} onClick={() => onChange(option.value)}>{option.label}</button>)}</div>;
}
