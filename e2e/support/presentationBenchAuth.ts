/** The browser bench injects only the local fixture token; production Supabase auth is untested. */
export async function getBrowserAccessToken() {
  const response = await fetch('/__presentation_fixture');
  if (!response.ok) throw new Error('The local presentation fixture is unavailable.');
  const fixture = await response.json();
  return typeof fixture.token === 'string' ? fixture.token : null;
}
