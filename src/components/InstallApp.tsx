import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Download,
  MoreVertical,
  Plus,
  Share,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { useApp } from "../store";
import { Modal, useToast } from "./UI";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export default function InstallApp() {
  const { state } = useApp();
  const { notify } = useToast();
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isSafari, setIsSafari] = useState(false);
  const [fabVisible, setFabVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const footer = document.querySelector(".client-footer");
      const footerTop = footer
        ? footer.getBoundingClientRect().top
        : Number.POSITIVE_INFINITY;
      const nearFooter = footerTop < window.innerHeight - 24;
      const enoughScroll = window.innerWidth > 760 || window.scrollY > 360;
      setFabVisible(enoughScroll && !nearFooter);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const ua = navigator.userAgent;
    const ios =
      /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIOS(ios);
    setIsSafari(
      ios
        ? /safari/i.test(ua) && !/crios|fxios|edgios|chrome/i.test(ua)
        : /safari/i.test(ua) && !/chrome|chromium|edg|android/i.test(ua),
    );
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setOpen(false);
      setPromptEvent(null);
      notify("¡DomiTacos quedó instalada! Ábrela desde tu pantalla de inicio.");
    };
    const openInstall = () => setOpen(true);

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("domitacos:install", openInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("domitacos:install", openInstall);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.role !== "client" || installed || standalone) return null;

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    setPromptEvent(null);
    if (choice.outcome === "accepted") {
      setInstalled(true);
      setOpen(false);
      notify("¡DomiTacos quedó instalada! Ábrela desde tu pantalla de inicio.");
    } else {
      notify("Puedes instalarla cuando quieras con este botón.", "info");
    }
  };

  const canPrompt = Boolean(promptEvent);

  return (
    <>
      <button
        type="button"
        className={`install-fab ${fabVisible ? "is-visible" : ""}`}
        onClick={() => setOpen(true)}
        aria-label="Instalar DomiTacos como aplicación"
        aria-hidden={!fabVisible}
        tabIndex={fabVisible ? 0 : -1}
        title="Instalar DomiTacos como aplicación"
      >
        <span className="install-fab__taco" aria-hidden="true">
          <img src="icons/taco-app.svg" alt="" />
        </span>
        <span className="install-fab__copy">
          <strong>Instalar app</strong>
          <small>Acceso directo en tu inicio</small>
        </span>
        <span className="install-fab__arrow" aria-hidden="true">
          <Download size={14} />
        </span>
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        className="install-modal"
        label="Instalar DomiTacos como aplicación"
      >
        <button
          type="button"
          className="install-modal__close icon-button"
          onClick={() => setOpen(false)}
          aria-label="Cerrar instalación"
        >
          <X size={18} />
        </button>
        <div className="install-modal__hero">
          <span className={`install-modal__taco ${isIOS ? "is-ios" : ""}`} aria-hidden="true">
            <img src="icons/taco-app.svg" alt="" />
            <span className="install-modal__spark install-modal__spark--one" />
            <span className="install-modal__spark install-modal__spark--two" />
          </span>
          <div>
            <span className="eyebrow eyebrow--small">DomiTacos en tu inicio</span>
            <h2>Lleva el antojo en tu bolsillo.</h2>
            <p>
              Instala DomiTacos como app: se abre a pantalla completa, con su taco en el
              inicio y sin pasar por el navegador.
            </p>
          </div>
        </div>

        <div className="install-benefits">
          <span><Sparkles size={13} /> Pantalla completa</span>
          <span><Smartphone size={13} /> Acceso directo</span>
          <span><Check size={13} /> Sin tienda de apps</span>
        </div>

        {canPrompt ? (
          <div className="install-action">
            <p>
              Tu navegador está listo. Al instalar se agregará el ícono de DomiTacos a tu
              pantalla de inicio o escritorio.
            </p>
            <button type="button" className="btn btn--primary btn--lg btn--full" onClick={install}>
              <img src="icons/taco-app.svg" alt="" className="install-action__icon" />
              Instalar ahora
              <ArrowRight size={17} />
            </button>
            <small className="install-action__note">
              Se abrirá la ventana de instalación de tu navegador. No descarga nada extra.
            </small>
          </div>
        ) : isIOS ? (
          <div className="install-steps">
            <p>
              {isSafari
                ? "En iPhone o iPad se instala desde Safari en tres pasos:"
                : "Abre esta página en Safari para poder instalarla como app:"}
            </p>
            <ol>
              <li>
                <span className="install-steps__num">1</span>
                <span>
                  <strong><Share size={14} /> Toca Compartir</strong>
                  Es el botón de la barra inferior de Safari.
                </span>
              </li>
              <li>
                <span className="install-steps__num">2</span>
                <span>
                  <strong><Plus size={14} /> Añadir a pantalla de inicio</strong>
                  Desliza el menú y elige esa opción.
                </span>
              </li>
              <li>
                <span className="install-steps__num">3</span>
                <span>
                  <strong><Check size={14} /> Confirma “Añadir”</strong>
                  El taco de DomiTacos aparecerá en tu inicio.
                </span>
              </li>
            </ol>
            {!isSafari && (
              <p className="install-steps__warning">
                Si no ves “Añadir a pantalla de inicio”, copia la dirección y ábrela en Safari.
              </p>
            )}
          </div>
        ) : (
          <div className="install-steps">
            <p>
              Tu navegador puede instalarla desde el menú. Busca la opción
              <strong> “Instalar DomiTacos”</strong> o <strong>“Instalar este sitio como app”</strong>.
            </p>
            <ol>
              <li>
                <span className="install-steps__num">1</span>
                <span>
                  <strong><MoreVertical size={14} /> Abre el menú del navegador</strong>
                  Los tres puntos o el menú superior derecho.
                </span>
              </li>
              <li>
                <span className="install-steps__num">2</span>
                <span>
                  <strong><Download size={14} /> Elige “Instalar app”</strong>
                  También puede aparecer como “Aplicaciones” → “Instalar este sitio”.
                </span>
              </li>
              <li>
                <span className="install-steps__num">3</span>
                <span>
                  <strong><Check size={14} /> Confirma la instalación</strong>
                  El acceso directo quedará en tu inicio o escritorio.
                </span>
              </li>
            </ol>
          </div>
        )}

        <div className="install-modal__foot">
          <span className="install-modal__foot-icon"><Check size={13} /></span>
          <span>
            <strong>Hecha para tu teléfono</strong>
            <small>Se abre a pantalla completa y conserva tus datos en el dispositivo.</small>
          </span>
        </div>
      </Modal>
    </>
  );
}
