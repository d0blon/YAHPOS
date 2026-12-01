/**
 * YAHPOS! UI — public barrel.
 *
 * Always import primitives from `@/components/ui`:
 *
 *   import { Button, Card, Modal, Table, toast, AppToaster } from "@/components/ui";
 *
 * Never reach into a sibling file with a relative path ("../../ui/button"),
 * and never deep-import a single component from here — the barrel is the
 * stable contract and survives file moves. See README.md for usage rules.
 */

/* Actions */
export { Button, buttonVariants, type ButtonProps } from "./button";

/* Forms */
export { Input, inputBase, inputSizes, type InputProps } from "./input";
export { Textarea, type TextareaProps } from "./textarea";
export { Select, type SelectProps } from "./select";
export { Label } from "./label";
export { Checkbox } from "./checkbox";
export { Switch } from "./switch";
export {
  Field,
  FieldLabel,
  FieldHint,
  FieldError,
  FieldGroup,
} from "./field";

/* Surfaces */
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  cardVariants,
  type CardVariant,
} from "./card";
export { Badge, badgeVariants, type BadgeProps } from "./badge";
export { Skeleton, type SkeletonProps } from "./skeleton";

/* Data */
export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
  TableEmpty,
  type TableEmptyProps,
} from "./table";

/* Overlays */
export { Modal, type ModalProps, type ModalSize } from "./modal";
export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "./dialog";
export { Tabs, TabsList, TabsTrigger, TabsContent } from "./tabs";

/* Feedback */
export { toast, AppToaster } from "./toast";

/* Navigation / misc */
export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
} from "./dropdown-menu";
