import { kinshipLabels, kinshipStyles } from './kinship-settings.js'
import { z } from 'zod'

export const RegisterSchema = z.object({
  displayName: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
})

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
})

export const GoogleLoginSchema = z.object({
  idToken: z.string().min(1),
})

export const UpdateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(200),
})

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(200),
})

export const FamilyCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
})

const KinshipSettingsSchema = z.object({
  style: z.enum(kinshipStyles),
  labels: z.partialRecord(z.enum(Object.keys(kinshipLabels)), z.string().trim().min(1).max(32)),
})

export const FamilyPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  visibility: z.enum(['private', 'unlisted', 'public', 'password_protected']).optional(),
  kinshipSettings: KinshipSettingsSchema.optional(),
  viewPassword: z.string().min(4).max(200).nullable().optional(),
})

// lastName has no `.default('')` here on purpose: this object is shared between "create"
// schemas (where an omitted lastName should become '') and "patch" schemas (where an
// omitted lastName must mean "leave unchanged", not "reset to empty" — Zod's `.default()`
// fires on any absent key even under `.partial()`, which would silently wipe the column).
// Create-flavored schemas below opt in to the default explicitly.
const personFields = {
  firstName: z.string().trim().min(1).max(200),
  lastName: z.string().trim().max(200),
  gender: z.enum(['M', 'F']),
  birthDate: z.string().date().nullable().optional(),
  birthDateText: z.string().max(200).nullable().optional(),
  deathDate: z.string().date().nullable().optional(),
  deathDateText: z.string().max(200).nullable().optional(),
  isAlive: z.boolean().optional(),
  birthplace: z.string().max(200).nullable().optional(),
  deathplace: z.string().max(200).nullable().optional(),
  profession: z.string().max(200).nullable().optional(),
  bio: z.string().max(5000).nullable().optional(),
  photoUrl: z.string().url().nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  fatherId: z.string().uuid().nullable().optional(),
  motherId: z.string().uuid().nullable().optional(),
}

export const PersonCreateSchema = z.object({ ...personFields, lastName: personFields.lastName.default('') })
export const PersonPatchSchema = z.object(personFields).partial()

export const SpouseSchema = z.object({
  spouseId: z.string().uuid(),
  status: z.enum(['current', 'ex']).default('current'),
})

export const InviteCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  grantRole: z.enum(['moderator']).nullable().optional(),
})

export const CheckoutSchema = z.object({
  planId: z.string().min(1),
})

export const AdminUserPatchSchema = z.object({
  planId: z.string().min(1).optional(),
  isAdmin: z.boolean().optional(),
})

const CreatePersonOp = z.object({
  type: z.literal('create_person'),
  id: z.string().uuid(),
  ...personFields,
  lastName: personFields.lastName.default(''),
})

const UpdatePersonOp = z.object({
  type: z.literal('update_person'),
  id: z.string().uuid(),
  ...z.object(personFields).partial().shape,
})

const DeletePersonOp = z.object({
  type: z.literal('delete_person'),
  id: z.string().uuid(),
})

const SetParentsOp = z.object({
  type: z.literal('set_parents'),
  id: z.string().uuid(),
  fatherId: z.string().uuid().nullable(),
  motherId: z.string().uuid().nullable(),
})

const AddSpouseOp = z.object({
  type: z.literal('add_spouse'),
  personA: z.string().uuid(),
  personB: z.string().uuid(),
  status: z.enum(['current', 'ex']).default('current'),
})

const RemoveSpouseOp = z.object({
  type: z.literal('remove_spouse'),
  personA: z.string().uuid(),
  personB: z.string().uuid(),
})

export const TreeOperationSchema = z.discriminatedUnion('type', [
  CreatePersonOp,
  UpdatePersonOp,
  DeletePersonOp,
  SetParentsOp,
  AddSpouseOp,
  RemoveSpouseOp,
])

export const BulkTreeOperationsSchema = z.object({
  operations: z.array(TreeOperationSchema).min(1).max(200),
})
