// Proyectos destacados en la landing: salen del CMS al compilar (los marca "destacado" la consola).
import { getCms } from '../lib/cms';

export async function GET() {
  const { projects } = await getCms();
  return new Response(JSON.stringify(projects), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
