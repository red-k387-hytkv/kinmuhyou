export async function signIn(client, email, password) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signOut(client) {
  const { error } = await client.auth.signOut();
  if (error) throw error;
}
