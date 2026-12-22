"use client";

import { useState } from "react";
import { ArrowRight, Bookmark, Check, FileText, LayoutDashboard, Sparkles } from "lucide-react";

const previews = [
  { label: "Discover", icon: Sparkles, title: "Find a role worth exploring", detail: "See why a role fits your experience and check the original posting." },
  { label: "Resume advice", icon: FileText, title: "Choose your strongest resume", detail: "Compare your original resumes and review suggested improvements." },
  { label: "Track", icon: LayoutDashboard, title: "Keep applications organized", detail: "Record applications after submitting and see your progress over time." },
];

export function Landing({ onSignIn, onRegister, allowSignup }: { onSignIn: () => void; onRegister: () => void; allowSignup: boolean }) {
  const [step, setStep] = useState(0);
  const current = previews[step];
  return (
    <main className="landing">
      <nav className="landingNav" aria-label="Public navigation">
        <div className="brand"><img alt="" width="35" height="35" src="/orbit.svg" /> Orbit</div>
        <div className="row"><button className="outline" onClick={onSignIn}>Sign in</button>{allowSignup && <button className="primary" onClick={onRegister}>Create account <ArrowRight /></button>}</div>
      </nav>
      <section className="landingHero">
        <div className="landingIntro">
          <div className="landingTag"><Sparkles /> Job search workspace</div>
          <h1>Find your next role with a clearer plan.</h1>
          <p>Discover relevant openings, compare your resumes and keep track of applications in one workspace.</p>
          <div className="row wrap"><button className="primary" onClick={allowSignup ? onRegister : onSignIn}>Get started <ArrowRight /></button>{allowSignup && <button className="outline" onClick={onSignIn}>Sign in</button>}</div>
          <small>Built for students and early-career applicants.</small>
        </div>
        <div className="landingPreview">
          <div className="previewHeader"><img alt="" width="26" height="26" src="/orbit.svg" /> Orbit <span>Interactive preview</span></div>
          <div className="previewTabs" aria-label="Preview workflow">
            {previews.map(({ label, icon: Icon }, i) => <button key={label} aria-pressed={step === i} onClick={() => setStep(i)}><Icon />{label}</button>)}
          </div>
          <div className="previewContent" aria-live="polite">
            <small>Example workspace</small>
            <h2>{current.title}</h2><p>{current.detail}</p>
            {step === 0 ? <div className="previewExample"><Bookmark /><div><strong>Software Engineering Intern</strong><small>Example company · Bengaluru</small></div></div> : step === 1 ? <div className="previewExample"><FileText /><div><strong>Engineering resume</strong><small>Review matching skills and suggested edits</small></div></div> : <div className="previewExample"><Check /><div><strong>Application recorded</strong><small>View your application history in Calendar</small></div></div>}
          </div>
        </div>
      </section>
    </main>
  );
}
