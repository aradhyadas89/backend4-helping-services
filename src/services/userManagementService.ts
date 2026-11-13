import { getUserModel } from '../models/User';
import { NotFoundException } from '../middlewares/errorHandler';
import { UserRole } from '../types';

export const userManagementService = {
  async getUsers(params: { role?: string; limit?: number; skip?: number }): Promise<any[]> {
    const UserModel = getUserModel();
    const query: any = {};

    if (params.role && params.role !== 'all') {
      query.role = params.role;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const users = await UserModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return users.map((u) => u.toJSON());
  },

  async updateUserStatus(userId: string, isActive: boolean): Promise<any> {
    const UserModel = getUserModel();
    const user = await UserModel.findById(userId);

    if (!user) {
      throw new NotFoundException(`User not found with ID: ${userId}`);
    }

    user.is_active = isActive;
    await user.save();

    return user.toJSON();
  },

  async updateUserRole(userId: string, role: UserRole): Promise<any> {
    const UserModel = getUserModel();
    const user = await UserModel.findById(userId);

    if (!user) {
      throw new NotFoundException(`User not found with ID: ${userId}`);
    }

    user.role = role;
    await user.save();

    return user.toJSON();
  },

  async deleteUser(userId: string): Promise<void> {
    const UserModel = getUserModel();
    const result = await UserModel.findByIdAndDelete(userId);

    if (!result) {
      throw new NotFoundException(`User not found with ID: ${userId}`);
    }
  },
};
