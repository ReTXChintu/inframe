import { useState } from "react";
import { formatBytes } from "@/lib/format";
import { useAndroidApp } from "@/lib/androidApp";
import { AnchorButton, Ic, IconButton, LogoMark } from "./ui";

/** A quiet link to the app. Nothing at all until a release has published one. */
export function AndroidAppLink({ label = "Get the Android app" }: { label?: string }) {
  const { data } = useAndroidApp();
  if (!data) return null;
  return (
    <a href={data.url} download className="lk" title={`InFrame for Android ${data.version}, ${formatBytes(data.size)}`}>
      <Ic n="phone" s={18} />
      {label}
    </a>
  );
}

const HIDE = "inframe:no-app-banner";

/** On an Android phone's browser: the app does this better. Once closed it stays closed. */
export function AndroidAppBanner() {
  const { data } = useAndroidApp();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE) === "1" || !/Android/i.test(navigator.userAgent);
    } catch {
      return true;
    }
  });
  if (!data || hidden) return null;
  return (
    <aside aria-label="The Android app" className="row" style={{ padding: "8px var(--gut)", background: "var(--a)", color: "var(--at)", gap: 10 }}>
      <LogoMark size={34} />
      <span className="grow">
        <b className="block">InFrame for Android</b>
        <span style={{ fontSize: 13 }}>Quicker to add photos, and it tells you about new ones.</span>
      </span>
      <AnchorButton href={data.url} download kind="sky" size="sm">
        Get it
      </AnchorButton>
      <IconButton
        label="Hide this"
        icon="x"
        s={18}
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(HIDE, "1");
          } catch {
            /* it comes back next time, that's all */
          }
        }}
      />
    </aside>
  );
}

/** On the Me page: version, size, and how to install it. */
export function AndroidAppCard() {
  const { data } = useAndroidApp();
  if (!data) return null;
  return (
    <section className="card col" style={{ gap: 12, padding: 20 }}>
      <h2 className="h2">InFrame for Android</h2>
      <p className="sub" style={{ fontSize: 14 }}>
        Add photos straight from your gallery, and hear about it when someone adds one you're in. If Android asks, let your browser install apps.
      </p>
      <div className="row wrap">
        <AnchorButton href={data.url} download icon="save" size="sm">
          Download the app
        </AnchorButton>
        <span className="sub num">
          Version {data.version}, {formatBytes(data.size)}
        </span>
      </div>
    </section>
  );
}
