import { SignIn, SignUp } from "@clerk/react";
import { ArrowRight } from "lucide-react";
import { Link } from "wouter";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const logoSrc = `${import.meta.env.BASE_URL}rub-logo.png`;

function SiteFooter({ variant }: { variant: "landing" | "auth" }) {
  const links = (
    <>
      <span className="footer-brand">Construct-X</span>
      <nav className="footer-links" aria-label="Rechtliche Informationen und Kontakt">
        <a href="https://www.ruhr-uni-bochum.de/de/impressum" target="_blank" rel="noopener noreferrer">Impressum</a>
        <a href="https://www.ruhr-uni-bochum.de/de/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a>
        <a href="https://www.inf.bi.ruhr-uni-bochum.de/iib/kontakt/index.html.de" target="_blank" rel="noopener noreferrer">Kontakt</a>
      </nav>
    </>
  );
  if (variant === "auth") {
    return <footer className="page-footer auth-footer">{links}</footer>;
  }
  return <footer className="landing-footer"><div className="landing-footer-inner">{links}</div></footer>;
}

function AuthFrame({ mode }: { mode: "sign-in" | "sign-up" }) {
  const isSignIn = mode === "sign-in";
  return <main className="auth-page">
    <aside className="auth-aside">
      <Link href="/" aria-label="Zur öffentlichen Startseite"><img className="auth-brand" src={logoSrc} alt="Ruhr-Universität Bochum · Computing in Engineering"/></Link>
      <div className="auth-aside-copy"><div className="auth-aside-kicker">CONSTRUCT-X · TERMINKOORDINATION</div><h1>Planung, die auf der Baustelle ankommt.</h1><p>Ein gemeinsamer, verlässlicher Blick auf Termine, Vorgänge und Zuständigkeiten — für die Teams hinter RUB-Bauprojekten.</p></div>
      <div className="auth-aside-meta"><i/> Ruhr-Universität Bochum <span>·</span> Computing in Engineering</div>
    </aside>
    <section className="auth-main">
      <div className="auth-main-content">
        <Link href="/" aria-label="Zur Startseite"><img className="auth-mobile-brand" src={logoSrc} alt="Ruhr-Universität Bochum · Computing in Engineering"/></Link>
        <div className="auth-card-intro"><div className="auth-kicker">{isSignIn ? "WILLKOMMEN ZURÜCK" : "ZUGANG ZUR PLANUNG"}</div><h2>{isSignIn ? "Bei Construct-X anmelden" : "Konto erstellen"}</h2><p>{isSignIn ? "Melden Sie sich an, um Ihre Projektpläne weiterzuführen." : "Erstellen Sie Ihren Zugang für die RUB-Terminplanung."}</p></div>
        <div className="auth-clerk-root">{isSignIn
          ? <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`}/>
          : <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`}/>}
        </div>
        <Link href="/" className="auth-back">Zur öffentlichen Startseite</Link>
      </div>
      <SiteFooter variant="auth"/>
    </section>
  </main>;
}

export function SignInPage() { return <AuthFrame mode="sign-in"/>; }
export function SignUpPage() { return <AuthFrame mode="sign-up"/>; }

function Blueprint() {
  const rows = [
    { label: "Rohbau · Ebene 01", left: "8%", width: "37%", tint: "" },
    { label: "Fassade Nord", left: "25%", width: "43%", tint: "amber" },
    { label: "TGA-Rohinstallation", left: "43%", width: "35%", tint: "pale" },
    { label: "Innenausbau", left: "58%", width: "30%", tint: "" },
  ];
  return <div className="landing-visual" aria-label="Schematische Bauablaufplanung">
    <div className="landing-blueprint"/>
    <div className="plan-sheet">
      <div className="sheet-head"><div><small>PROJEKTPLAN · RUB CIE</small><b>Erweiterungsbau · Bochum</b></div><span className="sheet-stamp">FREIGEGEBEN</span></div>
      <div className="sheet-timeline"><span>VORGANG</span><span>APR</span><span>MAI</span><span>JUN</span><span>JUL</span><span>AUG</span></div>
      {rows.map(row => <div className="sheet-row" key={row.label}><label>{row.label}</label><div className="sheet-track"><i className={`sheet-bar ${row.tint}`} style={{ left: row.left, width: row.width }}/></div></div>)}
      <div className="sheet-row"><label>Abnahme Rohbau</label><div className="sheet-track"><i className="sheet-milestone" style={{ left: "66%" }}/></div></div>
      <div className="sheet-foot"><span>REV. 04 · 18. MÄRZ 2025</span><span>BAUABLAUF · CIE</span></div>
    </div>
  </div>;
}

export function PublicLanding() {
  return <main className="landing-page">
    <header className="landing-top"><Link href="/" aria-label="Construct-X Startseite"><img className="landing-logo" src={logoSrc} alt="Ruhr-Universität Bochum · Computing in Engineering"/></Link>
      <nav className="landing-nav" aria-label="Hauptnavigation"><Link href="/sign-in" className="landing-signin">Anmelden</Link><Link href="/sign-up" className="landing-signup">Zugang erstellen</Link></nav>
    </header>
    <section className="landing-hero">
      <div className="landing-copy"><div className="eyebrow">RUB · COMPUTING IN ENGINEERING</div><h1>Ein Bauablauf.<br/><span>Ein gemeinsamer</span><br/>Stand.</h1><p>Termine, Vorgänge und Abstimmungen an einem Ort. Construct-X hält Projektteams auf demselben Planungsstand — vom ersten Import bis zur nächsten Entscheidung.</p>
        <div className="landing-actions"><Link href="/sign-in" className="landing-primary">Zur Projektplanung <ArrowRight size={15}/></Link><Link href="/sign-up" className="landing-secondary">Noch kein Zugang? Konto erstellen</Link></div>
      </div><Blueprint/>
    </section>
    <SiteFooter variant="landing"/>
  </main>;
}
