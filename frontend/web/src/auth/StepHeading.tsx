import { useEffect, useRef } from "react";

/** Heading for a sign-in step; takes focus when a later step opens. */
export function StepHeading({
  title,
  description,
  focusOnMount = true,
}: {
  title: string;
  description: string;
  focusOnMount?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnMount) heading.current?.focus();
  }, [focusOnMount]);
  return (
    <>
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      <p className="login-sub">{description}</p>
    </>
  );
}
