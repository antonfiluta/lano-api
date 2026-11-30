import { Injectable } from '@nestjs/common';
import { BoardsRepository, type PublicBoard } from './boards.repository.js';
import type { CreateBoardDto, UpdateBoardDto } from './boards.schemas.js';

@Injectable()
export class BoardsService {
  constructor(private readonly boards: BoardsRepository) {}

  create(userId: string, dto: CreateBoardDto): Promise<PublicBoard> {
    return this.boards.createWithOwner(
      {
        title: dto.title ?? 'New Board',
        description: dto.description ?? '',
      },
      userId,
    );
  }

  listMine(userId: string) {
    return this.boards.findManyByUser(userId);
  }

  async findOne(id: string): Promise<PublicBoard> {
    const board = await this.boards.findById(id);
    // Guard уже проверил членство. Если board стал soft-deleted между guard и сервисом — 404.
    if (!board) {
      const { NotFoundException } = await import('@nestjs/common');
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
    return board;
  }

  update(id: string, dto: UpdateBoardDto): Promise<PublicBoard> {
    return this.boards.update(id, dto);
  }

  remove(id: string): Promise<void> {
    return this.boards.softDelete(id);
  }
}
