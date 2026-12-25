export function isEduEmail(email: string) {
  return email.trim().toLowerCase().endsWith('.edu');
}
