// Shared by the dashboard sign-in and the client portal sign-in. Styles: .login-art in esign.css.
// Faint skeleton of a proposal and a project timeline, drawn behind the sign-in card.
export const LOGIN_ART = `<svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <g class="la-sheet">
    <rect class="la-frame" x="120" y="110" width="380" height="540" rx="18"/>
    <rect class="la-fill" x="156" y="150" width="54" height="54" rx="12"/>
    <rect class="la-fill" x="156" y="228" width="230" height="16" rx="8"/>
    <rect class="la-fill soft" x="156" y="256" width="150" height="10" rx="5"/>
    <rect class="la-fill soft" x="156" y="296" width="308" height="8" rx="4"/>
    <rect class="la-fill soft" x="156" y="314" width="290" height="8" rx="4"/>
    <rect class="la-fill soft" x="156" y="332" width="220" height="8" rx="4"/>
    <line class="la-rule" x1="156" y1="378" x2="464" y2="378"/>
    <rect class="la-fill soft" x="156" y="398" width="130" height="10" rx="5"/><rect class="la-fill soft" x="404" y="398" width="60" height="10" rx="5"/>
    <line class="la-rule" x1="156" y1="426" x2="464" y2="426"/>
    <rect class="la-fill soft" x="156" y="446" width="160" height="10" rx="5"/><rect class="la-fill soft" x="404" y="446" width="60" height="10" rx="5"/>
    <line class="la-rule" x1="156" y1="474" x2="464" y2="474"/>
    <rect class="la-fill" x="156" y="494" width="80" height="12" rx="6"/><rect class="la-fill" x="384" y="494" width="80" height="12" rx="6"/>
    <path class="la-sig" d="M160 590c18-22 30-30 36-18s-10 30 2 26 22-34 34-30-2 26 10 24 18-14 28-14"/>
    <line class="la-rule" x1="156" y1="612" x2="330" y2="612"/>
  </g>
  <g class="la-gantt">
    <rect class="la-frame" x="560" y="170" width="540" height="440" rx="18"/>
    <rect class="la-fill" x="596" y="206" width="140" height="14" rx="7"/>
    <g class="la-grid">
      <line x1="720" y1="246" x2="720" y2="580"/><line x1="790" y1="246" x2="790" y2="580"/><line x1="860" y1="246" x2="860" y2="580"/>
      <line x1="930" y1="246" x2="930" y2="580"/><line x1="1000" y1="246" x2="1000" y2="580"/>
    </g>
    <rect class="la-fill soft" x="596" y="272" width="84" height="10" rx="5"/><rect class="la-bar" x="720" y="266" width="120" height="22" rx="11" style="--d:.1s"/>
    <rect class="la-fill soft" x="596" y="324" width="70" height="10" rx="5"/><rect class="la-bar" x="800" y="318" width="150" height="22" rx="11" style="--d:.25s"/>
    <rect class="la-fill soft" x="596" y="376" width="92" height="10" rx="5"/><rect class="la-bar" x="880" y="370" width="110" height="22" rx="11" style="--d:.4s"/>
    <rect class="la-fill soft" x="596" y="428" width="64" height="10" rx="5"/><rect class="la-bar" x="930" y="422" width="130" height="22" rx="11" style="--d:.55s"/>
    <rect class="la-fill soft" x="596" y="480" width="78" height="10" rx="5"/><rect class="la-bar" x="1000" y="474" width="64" height="22" rx="11" style="--d:.7s"/>
    <path class="la-rule" d="M840 277h-10v52M950 329h10v52M990 381h-20v52"/>
    <circle class="la-dot" cx="1064" cy="537" r="9"/>
    <line class="la-rule dashed" x1="596" y1="537" x2="1052" y2="537"/>
  </g>
</svg>`;
