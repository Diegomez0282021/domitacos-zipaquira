import { useEffect, useRef } from "react";

/**
 * Mensaje de error de formulario que, al aparecer, lleva la vista hasta él y
 * lo resalta. Evita que el usuario tenga que buscar por qué no lo deja seguir.
 */
export function FormError({
  message,
  className = "form-error",
}: {
  message: string;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!message || !ref.current) return;
    const element = ref.current;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    element.classList.remove("attention-flash");
    // Reinicia la animación aunque el mismo error se repita.
    void element.offsetWidth;
    element.classList.add("attention-flash");
    const timer = window.setTimeout(
      () => element.classList.remove("attention-flash"),
      1400,
    );
    return () => window.clearTimeout(timer);
  }, [message]);

  if (!message) return null;
  return (
    <p ref={ref} className={className} role="alert">
      {message}
    </p>
  );
}
