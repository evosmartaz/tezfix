import type { LatLng } from '@tezfiks/shared';
import { DEMO_CUSTOMER } from './demo.constants';

/**
 * Demo seed people (spec 17, plan lane B6). Phones are valid Azerbaijani mobiles reserved for the demo; the apps log in by
 * email, so each person also has an address on the reserved .test domain (never deliverable; docs/demo.md, OTP_BYPASS_EMAILS).
 */
export const SEED_PEOPLE = {
  elvin: { phone: '+994502000001', email: 'elvin@demo.tezfiks.test', firstName: 'Elvin', lastName: 'Məmmədov' },
  samir: { phone: '+994502000002', email: 'samir@demo.tezfiks.test', firstName: 'Samir', lastName: 'Quliyev' },
  vuqar: { phone: '+994502000003', email: 'vuqar@demo.tezfiks.test', firstName: 'Vüqar', lastName: 'Nəbiyev' },
  rauf: { phone: '+994502000011', email: 'rauf@demo.tezfiks.test', firstName: 'Rauf', lastName: 'Hüseynov' },
  tural: { phone: '+994502000012', email: 'tural@demo.tezfiks.test', firstName: 'Tural', lastName: 'Əliyev' },
  kamran: { phone: '+994502000013', email: 'kamran@demo.tezfiks.test', firstName: 'Kamran', lastName: 'Səfərov' },
  nizami: { phone: '+994552000021', email: 'nizami@demo.tezfiks.test', firstName: 'Nizami', lastName: 'Talıbov' },
  aysel: { phone: '+994552000022', email: 'aysel@demo.tezfiks.test', firstName: 'Aysel', lastName: 'Qasımova' },
  kontur: { phone: '+994552000023', email: 'leyla@demo.tezfiks.test', firstName: 'Leyla', lastName: 'Rzayeva' },
  demo: { phone: DEMO_CUSTOMER.phone, email: DEMO_CUSTOMER.email, firstName: DEMO_CUSTOMER.firstName, lastName: DEMO_CUSTOMER.lastName },
} as const;

export type SeedPersonKey = keyof typeof SEED_PEOPLE;

/** Places around the Baku centre (all inside the res-7 rings that dispatch reaches first). */
export const SEED_PLACES = {
  /** Elvin's base: Sahil, ~400 m from Fountain Square. */
  elvinBase: { lat: 40.3758, lng: 49.8489 },
  /** FixPro MMC office (Nərimanov). */
  fixproBase: { lat: 40.3929, lng: 49.8668 },
  /** Kamran's position when the in-progress job starts. */
  kamranStart: { lat: 40.3912, lng: 49.8721 },
  turalStart: { lat: 40.3935, lng: 49.8642 },
  nizamiHome: { lat: 40.3769, lng: 49.8462, street: 'Nizami küçəsi', building: '67', district: 'Səbail' },
  ayselHome: { lat: 40.3804, lng: 49.8513, street: 'Rəşid Behbudov küçəsi', building: '12', district: 'Səbail' },
  konturOffice: { lat: 40.3851, lng: 49.8592, street: 'Bülbül prospekti', building: '25', district: 'Nəsimi' },
} satisfies Record<string, LatLng & Record<string, unknown>>;

export const FIXPRO = {
  name: 'FixPro MMC',
  voen: '1700234561',
  legalForm: 'MMC' as const,
  baseAddress: 'Təbriz küçəsi 44, Nərimanov',
  trades: ['electrical', 'plumbing', 'air-conditioning', 'renovation-crew'],
  serviceRadiusKm: 15,
};

export const KONTUR = { companyName: 'Kontur MMC', voen: '1234567890', legalForm: 'MMC' as const, contactPerson: 'Leyla Rzayeva' };

/** Final wallet balances the demo needs (qəpik, available): Elvin 34 AZN, FixPro 240 AZN. */
export const FINAL_BALANCES = { elvin: 3400, fixpro: 24_000 };

/** Customer wallet funding (qəpik). */
export const CUSTOMER_FUNDING = { nizami: 10_000, aysel: 8_000, kontur: 50_000 };

/** One login line printed by the seed and listed in docs/demo.md. */
export interface DemoLogin {
  /** The apps log in with this address (OTP_BYPASS_EMAILS + OTP_BYPASS_CODE in the demo). */
  email: string;
  phone: string;
  name: string;
  role: string;
  app: 'customer' | 'pro' | 'pro + company panel';
}

const login = (key: SeedPersonKey, name: string, role: string, app: DemoLogin['app']): DemoLogin => ({
  email: SEED_PEOPLE[key].email,
  phone: SEED_PEOPLE[key].phone,
  name,
  role,
  app,
});

export const DEMO_LOGINS: DemoLogin[] = [
  login('elvin', 'Elvin Məmmədov', 'Solo handyman (santexnik), APPROVED, 34 AZN', 'pro'),
  login('samir', 'Samir Quliyev', 'Solo handyman, KYC pending review', 'pro'),
  login('vuqar', 'Vüqar Nəbiyev', 'Solo handyman, BLOCKED', 'pro'),
  login('rauf', 'Rauf Hüseynov', 'FixPro MMC manager (İdarəedici), company balance 240 AZN', 'pro + company panel'),
  login('tural', 'Tural Əliyev', 'FixPro MMC worker', 'pro'),
  login('kamran', 'Kamran Səfərov', 'FixPro MMC worker (one job en route)', 'pro'),
  login('nizami', 'Nizami Talıbov', 'Customer (individual), job in progress', 'customer'),
  login('aysel', 'Aysel Qasımova', 'Customer (individual), open guarantee case', 'customer'),
  login('kontur', 'Kontur MMC (Leyla Rzayeva)', 'Customer (company, VÖEN 1234567890), B2B project with 2 quotes', 'customer'),
  login('demo', 'Demo Müştəri', 'Demo customer (admin test requests)', 'customer'),
];
