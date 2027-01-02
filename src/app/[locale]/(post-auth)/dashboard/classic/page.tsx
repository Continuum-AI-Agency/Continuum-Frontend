import { redirect } from 'next/navigation';

// /dashboard/classic, the old Inicio's address. Owner 2027-01-01 (supersedes M11 a): the old Inicio
// is gone and Live is every brand's home, so this address sends every reader to Live at once, with
// no error page. /dashboard then draws Live, its not-yet state, or onboarding for a person with no
// brand yet.

export default function ClassicHomePage(_props: { searchParams?: Promise<unknown> }): never {
  redirect('/dashboard');
}
