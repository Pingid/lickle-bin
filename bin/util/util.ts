import { promises as fs } from 'node:fs'

const sudo_uid = process.env.SUDO_UID ? parseInt(process.env.SUDO_UID, 10) : undefined
const sudo_gid = process.env.SUDO_GID ? parseInt(process.env.SUDO_GID, 10) : undefined

export const fix_owner = async (path: string) => {
  if (sudo_uid !== undefined && sudo_gid !== undefined) {
    try {
      await fs.chown(path, sudo_uid, sudo_gid)
    } catch {}
  }
}

export const getUserOpts = () =>
  sudo_uid !== undefined && sudo_gid !== undefined ? { uid: sudo_uid, gid: sudo_gid } : {}

export const is_sudo = () => process.getuid?.() === 0
