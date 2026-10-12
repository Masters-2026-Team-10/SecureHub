import { absoluteTime, relativeTime } from "../lib/format";

export function Time({ value }: { value: string }) {
  return (
    <time dateTime={value} title={absoluteTime(value)}>
      {relativeTime(value)}
    </time>
  );
}
