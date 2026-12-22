import prisma from "../lib/prisma";

interface CreateImageData {
  checksum: string;
  mimeType: string;
  width: number;
  height: number;
  size: number;
  blurhash: string | null;
  ownerType: string;
  ownerId: string;
  variants: Record<string, string>;
}

export const imageRepository = {
  async findById(id: string) {
    return prisma.imageAsset.findUnique({
      where: { id },
    });
  },

  async findByChecksum(checksum: string) {
    return prisma.imageAsset.findFirst({
      where: { checksum },
    });
  },

  async create(data: CreateImageData) {
    return prisma.imageAsset.create({
      data,
    });
  },
};