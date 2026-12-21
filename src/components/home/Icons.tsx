export function Icon({ name }: { name: string }) {
  return <svg aria-hidden="true"><use href={'#' + name} /></svg>;
}

export function Symbols() {
  return (
    <svg className="symbols" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
     <symbol id="arrow" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></symbol>
     <symbol id="external" viewBox="0 0 24 24"><path d="M5 19 19 5M6 5h13v13"/></symbol>
     <symbol id="cross" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></symbol>
     <symbol id="menu" viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></symbol>
     <symbol id="chat" viewBox="0 0 24 24"><path d="M21 11.5a9 9 0 0 1-9.3 9 10 10 0 0 1-4-.95l-5 1.25 1.5-4.6A9 9 0 0 1 12 2.5a9 9 0 0 1 9 9Z"/><path strokeWidth="2.5" d="M8 11.5h.01m4 0h.01m4 0h.01"/></symbol>
     <symbol id="crown" viewBox="0 0 24 24"><path d="m2 6 5.4 4.2L12 4l4.6 6.2L22 6l-2.7 11H4.7L2 6ZM5.5 20h13"/></symbol>
     <symbol id="headset" viewBox="0 0 24 24"><path d="M3 14v-2a9 9 0 0 1 18 0v4c0 3-2 5-6 5h-3M3 12h3a1 1 0 0 1 1 1v5H5a2 2 0 0 1-2-2Zm18 0h-3a1 1 0 0 0-1 1v5h3"/></symbol>
     <symbol id="pen" viewBox="0 0 24 24"><path d="m12 6 4.5-4.5 6 6L18 12Zm0 0L4 9 2 22l13-2 3-8M2 22l6-6"/><circle cx="9.5" cy="14.5" r="2"/></symbol>
     <symbol id="code" viewBox="0 0 24 24"><path d="M7 6 1 12l6 6m10-12 6 6-6 6m-3-15-4 18"/></symbol>
     <symbol id="book" viewBox="0 0 24 24"><path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15"/></symbol>
     <symbol id="speed" viewBox="0 0 24 24"><path d="M4 19a10 10 0 1 1 16 0H4Zm8-5 5-6"/><circle cx="12" cy="14" r="1.6"/></symbol>
     <symbol id="wallet" viewBox="0 0 24 24"><path d="M19 8V4H5a2 2 0 0 0 0 4h16v13H5a2 2 0 0 1-2-2V6m18 6h-5a2 2 0 0 0 0 5h5"/></symbol>
     <symbol id="devices" viewBox="0 0 24 24"><path d="M12 17H2V4h17v3M6 21h6m-3-4v4"/><rect x="15" y="10" width="7" height="11" rx="1"/></symbol>
     <symbol id="team" viewBox="0 0 24 24"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 3.2a4 4 0 0 1 0 7.6M18 14.3a5 5 0 0 1 4 4.9V21"/></symbol>
     <symbol id="search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></symbol>
     <symbol id="copy" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V3H3v13h2"/></symbol>
     <symbol id="star" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M12 0C13.5 8.5 15.5 10.5 24 12c-8.5 1.5-10.5 3.5-12 12C10.5 15.5 8.5 13.5 0 12 8.5 10.5 10.5 8.5 12 0Z"/></symbol>
    </svg>
  );
}
