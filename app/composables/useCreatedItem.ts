/** The item a create form just made, handed to its view page (#100). */
export interface CreatedItem {
  key: string;
  /** The password it was created with, shown once on the view page. Null when unprotected. */
  password: string | null;
}

/**
 * Hands the item just created from the dashboard's form to `/view/:key`, in memory only: set before a
 * client-side navigation, read and cleared by the view page. The password never goes into the URL or
 * any storage, so a reload, or Back and Forward, no longer shows it ("It won't be shown again").
 */
export const useCreatedItem = () => useState<CreatedItem | null>('created-item', () => null);
