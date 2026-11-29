import { redirect } from "next/navigation";

// The flat, filterable "all projects" list that used to live at this URL
// now lives at /accounts/clients?view=all (the "All Projects" tab next to
// "By Client") — this route just forwards there so old links and
// bookmarks still land somewhere useful, carrying over any sort/category
// filter that was in the URL.
export default async function AccountProjectsListRedirect({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; category?: string }>;
}) {
  const { sort, category } = await searchParams;
  const params = new URLSearchParams({ view: "all" });
  if (sort) params.set("sort", sort);
  if (category) params.set("category", category);
  redirect(`/accounts/clients?${params.toString()}`);
}
