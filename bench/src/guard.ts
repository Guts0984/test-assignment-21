/** The bench deletes its stack's volumes, so it only ever runs on a project of its own. */
export const assertBenchProject = (project: string): string => {
  if (!/^[a-z0-9-]+-bench$/.test(project)) {
    throw new Error(`Refusing to run on "${project}": a bench project name ends with -bench`);
  }
  return project;
};
