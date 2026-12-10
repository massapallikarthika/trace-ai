export const ITEM_CATEGORIES = [
  'Camera & Optics',
  'Watches & Jewelry',
  'Electronics & Audio',
  'Stationery & Documents',
  'Keys & Accessories',
  'Bags & Luggage',
  'Other Personal Item',
] as const;

export const REFERENCE_SPECIMENS = [
  { label: 'Rangefinder Camera', src: '/src/assets/images/evidence_leather_camera_1796879184510.jpg' },
  { label: 'Field Watch', src: '/src/assets/images/evidence_mechanical_watch_1796879184208.jpg' },
  { label: 'Fountain Pen & Journal', src: '/src/assets/images/evidence_fountain_pen_1796879185327.jpg' },
  { label: 'Wireless Headphones', src: '/src/assets/images/evidence_headphones_case_1796879184567.jpg' },
  { label: 'Leather Keyring', src: '/src/assets/images/evidence_brass_keyring_1796879185099.jpg' },
] as const;

export const VAULT_SPECIMENS = [
  { label: 'Rangefinder Camera', src: '/src/assets/images/evidence_leather_camera_1796879184510.jpg' },
  { label: 'Field Watch', src: '/src/assets/images/evidence_mechanical_watch_1796879184208.jpg' },
  { label: 'Brass Keyring', src: '/src/assets/images/evidence_brass_keyring_1796879185099.jpg' },
] as const;

export const DEFAULT_HANDOFF_PLAN =
  'Meet at the nearest Railway Station RPF Help Desk, Metro Customer Care Counter, or Police Station during daylight hours (09:00 AM – 06:00 PM IST).';
