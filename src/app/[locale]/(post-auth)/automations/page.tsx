import { redirect } from 'next/navigation';

// The no-code workflow builder that lived here is retired; Watchman is what the
// Automations entry in the navigation now opens.
export default function AutomationsPage() {
  redirect('/automations/watchman');
}
