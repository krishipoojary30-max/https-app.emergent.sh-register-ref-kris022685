import { ScrollArea } from './ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { MessageSquare, Search, LogOut, Settings, Plus } from 'lucide-react';
import { motion } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';

export default function Sidebar({ user, chats, selectedChat, onSelectChat, onNewChat, onLogout, isLoading }) {
  const getInitials = (name) => {
    return name
      ?.split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || '?';
  };

  const getChatDisplay = (chat) => {
    if (chat.type === 'direct' && chat.other_user) {
      return {
        name: chat.other_user.name,
        avatar: chat.other_user.avatar_url,
        online: chat.other_user.online
      };
    } else if (chat.type === 'group') {
      return {
        name: chat.name || 'Group Chat',
        avatar: chat.avatar_url,
        online: false
      };
    }
    return { name: 'Unknown', avatar: null, online: false };
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return '';
    try {
      const date = new Date(timestamp);
      return formatDistanceToNow(date, { addSuffix: true });
    } catch {
      return '';
    }
  };

  return (
    <div className="w-full md:w-96 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-screen" data-testid="sidebar">
      {/* Header */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Avatar className="h-10 w-10">
              <AvatarImage src={user.avatar_url} />
              <AvatarFallback className="bg-primary text-primary-foreground">
                {getInitials(user.name)}
              </AvatarFallback>
            </Avatar>
            <div>
              <h3 className="font-semibold" style={{ fontFamily: 'Manrope, sans-serif' }}>
                {user.name}
              </h3>
              <p className="text-xs text-muted-foreground">Online</p>
            </div>
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-full"
              data-testid="logout-button"
              onClick={onLogout}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search conversations..."
            className="pl-10 rounded-xl bg-white dark:bg-slate-800 border-0"
            data-testid="search-chats-input"
          />
        </div>
      </div>

      {/* New Chat Button */}
      <div className="p-4">
        <Button
          onClick={onNewChat}
          className="w-full rounded-full h-11 font-medium"
          data-testid="new-chat-button"
        >
          <Plus className="mr-2 h-4 w-4" />
          New Chat
        </Button>
      </div>

      {/* Chat List */}
      <ScrollArea className="flex-1">
        <div className="px-2 pb-4" data-testid="chat-list">
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Loading chats...</div>
          ) : chats.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <MessageSquare className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No conversations yet</p>
              <p className="text-sm">Start a new chat to begin</p>
            </div>
          ) : (
            chats.map((chat) => {
              const display = getChatDisplay(chat);
              const isSelected = selectedChat?.id === chat.id;

              return (
                <motion.div
                  key={chat.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <button
                    onClick={() => onSelectChat(chat)}
                    className={`w-full p-3 rounded-xl flex items-start gap-3 transition-colors ${
                      isSelected
                        ? 'bg-primary/10 border border-primary/20'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                    data-testid={`chat-item-${chat.id}`}
                  >
                    <div className="relative">
                      <Avatar className="h-12 w-12">
                        <AvatarImage src={display.avatar} />
                        <AvatarFallback className="bg-primary/20 text-primary">
                          {getInitials(display.name)}
                        </AvatarFallback>
                      </Avatar>
                      {display.online && (
                        <span className="absolute bottom-0 right-0 block h-3 w-3 rounded-full ring-2 ring-slate-50 dark:ring-slate-900 bg-accent" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 text-left">
                      <div className="flex items-baseline justify-between mb-1">
                        <h4 className="font-medium text-sm truncate" style={{ fontFamily: 'Manrope, sans-serif' }}>
                          {display.name}
                        </h4>
                        {chat.last_message_time && (
                          <span className="text-xs text-muted-foreground ml-2 flex-shrink-0">
                            {formatTime(chat.last_message_time)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground truncate">
                        {chat.last_message || 'No messages yet'}
                      </p>
                    </div>
                  </button>
                </motion.div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
}