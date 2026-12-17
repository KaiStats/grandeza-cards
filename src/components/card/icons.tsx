// 20px stroke icons, one visual weight. Decorative: every use sits next to a text label.
const P = {
  contact: 'M4 19.5c1.2-3.2 4-5 8-5s6.8 1.8 8 5M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5Z',
  call: 'M5.5 4h3l1.5 4-2 1.3a10 10 0 0 0 6.7 6.7L16 14l4 1.5v3A1.5 1.5 0 0 1 18.4 20C10.9 19.6 4.4 13.1 4 5.6A1.5 1.5 0 0 1 5.5 4Z',
  text: 'M4.5 5.5h15v10h-9l-4 3.5v-3.5h-2z',
  email: 'M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6',
  website: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5s1.1-6.1 3.4-8.5Z',
  book: 'M5 6.5h14v13H5zM5 10.5h14M9 4.5v4M15 4.5v4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  replay: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4',
  linkedin: 'M6.5 9.5v8M6.5 6.2v.1M10.5 17.5v-8M10.5 13c0-2 1.3-3.5 3.2-3.5s2.8 1.3 2.8 3.5v4.5',
  x: 'M5 5l14 14M19 5l-14 14',
  instagram: 'M8 4.5h8a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1-3.5 3.5H8A3.5 3.5 0 0 1 4.5 16V8A3.5 3.5 0 0 1 8 4.5ZM12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM16.6 7.4v.1',
} as const;

export type IconName = keyof typeof P;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}
