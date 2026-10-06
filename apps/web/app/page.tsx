import { redirect } from "next/navigation";

export default async function HomePage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      value.forEach(v => query.append(key, v));
    } else if (value !== undefined) {
      query.set(key, value);
    }
  }
  const q = query.toString();
  redirect(`/deposits${q ? `?${q}` : ""}`);
}
