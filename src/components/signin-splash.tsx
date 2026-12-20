/**
 * Full-screen welcome after signing in: the C draws itself, the booked-time
 * square drops into place, then the name and greeting rise in. Hidden unless
 * <html data-splash> is set by SPLASH_SCRIPT. Purely decorative.
 */
const C_PATH =
  "M164 0H277C297.4 0 314 16.6 314 37V84C314 104.4 297.4 121 277 121H199C158.7 121 126 153.7 126 194V253C126 293.3 158.7 326 199 326H292C319 326 337.5 311 347 288C351.6 276.8 360 271 372 271H456C470.8 271 481 282.2 480 297C473.8 381.3 402.6 448 316 448H164C73.43 448 0 374.57 0 284V164C0 73.43 73.43 0 164 0Z";

export function SigninSplash() {
  return (
    <div className="signin-splash" aria-hidden="true" data-testid="signin-splash">
      <div className="signin-splash-inner">
        <svg className="signin-splash-mark" viewBox="-12 -12 504 472" width="96" height="90">
          <path className="signin-splash-c" d={C_PATH} pathLength={1} />
          <rect className="signin-splash-dot" x="336" y="36" width="144" height="144" rx="36" />
        </svg>
        <span className="signin-splash-word">CalBuz</span>
        <span className="signin-splash-hello signin-splash-in">Welcome back</span>
        <span className="signin-splash-hello signin-splash-new">Welcome to CalBuz</span>
      </div>
    </div>
  );
}
