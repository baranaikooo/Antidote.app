type AccountObject = { bucket_id: string; name: string };

export async function deleteAccountMedia(
  list: () => Promise<AccountObject[]>,
  remove: (bucket: string, paths: string[]) => Promise<void>,
  finish: () => Promise<void>,
): Promise<void> {
  // Bound each request. The database remembers the pending deletion and retries resume cleanup.
  for (let batch = 0; batch < 20; batch++) {
    const files = await list();
    if (!files.length) break;

    const pathsByBucket = new Map<string, string[]>();
    for (const { bucket_id, name } of files) {
      const paths = pathsByBucket.get(bucket_id) ?? [];
      paths.push(name);
      pathsByBucket.set(bucket_id, paths);
    }
    for (const [bucket, paths] of pathsByBucket) {
      await remove(bucket, paths);
    }
  }

  // This RPC independently checks storage again and refuses to delete a user with remaining files.
  await finish();
}
