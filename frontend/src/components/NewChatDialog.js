import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';
import { ScrollArea } from './ui/scroll-area';
import { Search, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

export default function NewChatDialog({ open, onOpenChange, token, onCreateChat }) {
  const [chatType, setChatType] = useState('direct');
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [groupName, setGroupName] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (open) {
      searchUsers();
    } else {
      // Reset form
      setChatType('direct');
      setSearchQuery('');
      setUsers([]);
      setSelectedUsers([]);
      setGroupName('');
    }
  }, [open]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery || open) {
        searchUsers();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const searchUsers = async () => {
    setIsSearching(true);
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/users?q=${encodeURIComponent(searchQuery)}`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      if (response.ok) {
        const data = await response.json();
        setUsers(data);
      }
    } catch (error) {
      console.error('Error searching users:', error);
    } finally {
      setIsSearching(false);
    }
  };

  const toggleUserSelection = (userId) => {
    setSelectedUsers(prev => {
      if (chatType === 'direct') {
        return [userId];
      } else {
        return prev.includes(userId)
          ? prev.filter(id => id !== userId)
          : [...prev, userId];
      }
    });
  };

  const handleCreate = () => {
    if (selectedUsers.length === 0) {
      toast.error('Please select at least one user');
      return;
    }

    if (chatType === 'group' && !groupName.trim()) {
      toast.error('Please enter a group name');
      return;
    }

    onCreateChat(selectedUsers, chatType, chatType === 'group' ? groupName : null);
  };

  const getInitials = (name) => {
    return name
      ?.split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || '?';
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="new-chat-dialog">
        <DialogHeader>
          <DialogTitle style={{ fontFamily: 'Manrope, sans-serif' }}>New Chat</DialogTitle>
          <DialogDescription>
            Start a conversation with someone new
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Chat Type Selection */}
          <div className="space-y-2">
            <Label>Chat Type</Label>
            <RadioGroup value={chatType} onValueChange={setChatType}>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="direct" id="direct" data-testid="chat-type-direct" />
                <Label htmlFor="direct" className="flex items-center gap-2 cursor-pointer">
                  <UserPlus className="h-4 w-4" />
                  Direct Message
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="group" id="group" data-testid="chat-type-group" />
                <Label htmlFor="group" className="flex items-center gap-2 cursor-pointer">
                  <Users className="h-4 w-4" />
                  Group Chat
                </Label>
              </div>
            </RadioGroup>
          </div>

          {/* Group Name (only for groups) */}
          {chatType === 'group' && (
            <div className="space-y-2">
              <Label htmlFor="group-name">Group Name</Label>
              <Input
                id="group-name"
                placeholder="Enter group name"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                data-testid="group-name-input"
              />
            </div>
          )}

          {/* User Search */}
          <div className="space-y-2">
            <Label>Search Users</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, email or phone"
                className="pl-10"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="search-users-input"
              />
            </div>
          </div>

          {/* User List */}
          <div className="space-y-2">
            <Label>Select {chatType === 'group' ? 'Members' : 'User'}</Label>
            <ScrollArea className="h-64 border rounded-lg p-2">
              {isSearching ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  Searching...
                </div>
              ) : users.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  No users found
                </div>
              ) : (
                <div className="space-y-1" data-testid="users-list">
                  {users.map((user) => (
                    <button
                      key={user.id}
                      onClick={() => toggleUserSelection(user.id)}
                      className={`w-full p-3 rounded-lg flex items-center gap-3 transition-colors ${
                        selectedUsers.includes(user.id)
                          ? 'bg-primary/10 border border-primary/20'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      data-testid={`user-item-${user.id}`}
                    >
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={user.avatar_url} />
                        <AvatarFallback className="bg-primary/20 text-primary">
                          {getInitials(user.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 text-left">
                        <p className="font-medium text-sm">{user.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {user.email || user.phone}
                        </p>
                      </div>
                      {selectedUsers.includes(user.id) && (
                        <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center">
                          <svg
                            className="h-3 w-3 text-primary-foreground"
                            fill="none"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>

          {/* Selected Count */}
          {selectedUsers.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {selectedUsers.length} user{selectedUsers.length > 1 ? 's' : ''} selected
            </p>
          )}
        </div>

        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="flex-1 rounded-full"
            data-testid="cancel-button"
          >
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={selectedUsers.length === 0 || (chatType === 'group' && !groupName.trim())}
            className="flex-1 rounded-full"
            data-testid="create-chat-button"
          >
            Create Chat
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}