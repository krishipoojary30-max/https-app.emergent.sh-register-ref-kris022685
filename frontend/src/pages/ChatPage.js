import { useState, useEffect } from 'react';
import Sidebar from '../components/Sidebar';
import ChatWindow from '../components/ChatWindow';
import NewChatDialog from '../components/NewChatDialog';
import { toast } from 'sonner';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

export default function ChatPage({ user, token, onLogout }) {
  const [chats, setChats] = useState([]);
  const [selectedChat, setSelectedChat] = useState(null);
  const [showNewChat, setShowNewChat] = useState(false);
  const [isLoadingChats, setIsLoadingChats] = useState(true);

  useEffect(() => {
    loadChats();
    // Poll for new chats every 5 seconds
    const interval = setInterval(loadChats, 5000);
    return () => clearInterval(interval);
  }, []);

  const loadChats = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/chats`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setChats(data);
      }
    } catch (error) {
      console.error('Error loading chats:', error);
    } finally {
      setIsLoadingChats(false);
    }
  };

  const handleCreateChat = async (participantIds, chatType, chatName) => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/chats`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: chatType,
          participant_ids: participantIds,
          name: chatName
        })
      });

      if (response.ok) {
        const newChat = await response.json();
        await loadChats();
        setSelectedChat(newChat);
        setShowNewChat(false);
        toast.success('Chat created!');
      } else {
        toast.error('Failed to create chat');
      }
    } catch (error) {
      toast.error('Network error');
    }
  };

  return (
    <div className="h-screen flex overflow-hidden" data-testid="chat-page">
      <Sidebar
        user={user}
        chats={chats}
        selectedChat={selectedChat}
        onSelectChat={setSelectedChat}
        onNewChat={() => setShowNewChat(true)}
        onLogout={onLogout}
        isLoading={isLoadingChats}
      />

      {selectedChat ? (
        <ChatWindow
          chat={selectedChat}
          user={user}
          token={token}
          onChatUpdate={loadChats}
        />
      ) : (
        <div className="flex-1 flex items-center justify-center bg-slate-50 dark:bg-slate-900">
          <div className="text-center">
            <div className="text-6xl mb-4">💬</div>
            <h2 className="text-2xl font-semibold mb-2" style={{ fontFamily: 'Manrope, sans-serif' }}>
              Select a chat to start messaging
            </h2>
            <p className="text-muted-foreground">Choose a conversation from the sidebar</p>
          </div>
        </div>
      )}

      <NewChatDialog
        open={showNewChat}
        onOpenChange={setShowNewChat}
        token={token}
        onCreateChat={handleCreateChat}
      />
    </div>
  );
}