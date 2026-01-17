from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Form
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
import jwt
import aiofiles
import shutil

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# JWT Configuration
JWT_SECRET = os.environ.get('JWT_SECRET', 'your-secret-key-change-in-production')
JWT_ALGORITHM = 'HS256'
JWT_EXPIRATION_HOURS = 24 * 7  # 7 days

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Security
security = HTTPBearer()

# Upload directory
UPLOAD_DIR = Path('/tmp/uploads')
UPLOAD_DIR.mkdir(exist_ok=True)

# ==================== Models ====================

class UserCreate(BaseModel):
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    password: str
    name: str
    avatar_url: Optional[str] = None

class UserLogin(BaseModel):
    identifier: str  # email or phone
    password: str

class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    email: Optional[str] = None
    phone: Optional[str] = None
    name: str
    avatar_url: Optional[str] = None
    bio: Optional[str] = None
    online: bool = False
    last_seen: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ChatCreate(BaseModel):
    type: str  # 'direct' or 'group'
    participant_ids: List[str]
    name: Optional[str] = None  # for groups
    avatar_url: Optional[str] = None

class Chat(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    type: str
    participant_ids: List[str]
    name: Optional[str] = None
    avatar_url: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    last_message: Optional[str] = None
    last_message_time: Optional[datetime] = None

class MessageCreate(BaseModel):
    chat_id: str
    content: str
    type: str = 'text'  # text, image, file
    file_url: Optional[str] = None
    file_name: Optional[str] = None
    file_type: Optional[str] = None

class Message(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    chat_id: str
    sender_id: str
    sender_name: str
    sender_avatar: Optional[str] = None
    content: str
    type: str = 'text'
    file_url: Optional[str] = None
    file_name: Optional[str] = None
    file_type: Optional[str] = None
    status: str = 'sent'  # sent, delivered, read
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    read_by: List[str] = Field(default_factory=list)

class MessageStatusUpdate(BaseModel):
    message_ids: List[str]
    status: str  # 'delivered' or 'read'

class TypingIndicator(BaseModel):
    chat_id: str
    is_typing: bool

# ==================== Helper Functions ====================

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

def create_token(user_id: str) -> str:
    expiration = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRATION_HOURS)
    payload = {
        'user_id': user_id,
        'exp': expiration
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

def decode_token(token: str) -> Optional[str]:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload.get('user_id')
    except jwt.ExpiredSignatureError:
        return None
    except jwt.InvalidTokenError:
        return None

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    token = credentials.credentials
    user_id = decode_token(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    
    user = await db.users.find_one({'id': user_id}, {'_id': 0, 'password_hash': 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    return user

# ==================== Auth Routes ====================

@api_router.post("/auth/register")
async def register(user_input: UserCreate):
    # Validate that at least email or phone is provided
    if not user_input.email and not user_input.phone:
        raise HTTPException(status_code=400, detail="Email or phone number is required")
    
    # Check if user already exists
    existing_user = None
    if user_input.email:
        existing_user = await db.users.find_one({'email': user_input.email})
    if not existing_user and user_input.phone:
        existing_user = await db.users.find_one({'phone': user_input.phone})
    
    if existing_user:
        raise HTTPException(status_code=400, detail="User already exists")
    
    # Hash password
    password_hash = hash_password(user_input.password)
    
    # Create user
    user_dict = user_input.model_dump(exclude={'password'})
    user_obj = User(**user_dict)
    doc = user_obj.model_dump()
    doc['password_hash'] = password_hash
    doc['created_at'] = doc['created_at'].isoformat()
    doc['last_seen'] = doc['last_seen'].isoformat()
    
    await db.users.insert_one(doc)
    
    # Create token
    token = create_token(user_obj.id)
    
    return {
        'token': token,
        'user': user_obj.model_dump()
    }

@api_router.post("/auth/login")
async def login(login_input: UserLogin):
    # Find user by email or phone
    user = await db.users.find_one({
        '$or': [
            {'email': login_input.identifier},
            {'phone': login_input.identifier}
        ]
    })
    
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # Verify password
    if not verify_password(login_input.password, user['password_hash']):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # Update last seen and online status
    await db.users.update_one(
        {'id': user['id']},
        {'$set': {
            'online': True,
            'last_seen': datetime.now(timezone.utc).isoformat()
        }}
    )
    
    # Create token
    token = create_token(user['id'])
    
    # Remove sensitive data
    user.pop('password_hash', None)
    user.pop('_id', None)
    
    return {
        'token': token,
        'user': user
    }

@api_router.get("/auth/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return current_user

# ==================== User Routes ====================

@api_router.get("/users")
async def search_users(q: str = '', current_user: dict = Depends(get_current_user)):
    query = {'id': {'$ne': current_user['id']}}
    if q:
        query['$or'] = [
            {'name': {'$regex': q, '$options': 'i'}},
            {'email': {'$regex': q, '$options': 'i'}},
            {'phone': {'$regex': q, '$options': 'i'}}
        ]
    
    users = await db.users.find(query, {'_id': 0, 'password_hash': 0}).limit(50).to_list(50)
    return users

@api_router.get("/users/{user_id}")
async def get_user(user_id: str, current_user: dict = Depends(get_current_user)):
    user = await db.users.find_one({'id': user_id}, {'_id': 0, 'password_hash': 0})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

@api_router.put("/users/me")
async def update_profile(name: Optional[str] = None, bio: Optional[str] = None, 
                        avatar_url: Optional[str] = None,
                        current_user: dict = Depends(get_current_user)):
    update_data = {}
    if name:
        update_data['name'] = name
    if bio is not None:
        update_data['bio'] = bio
    if avatar_url:
        update_data['avatar_url'] = avatar_url
    
    if update_data:
        await db.users.update_one(
            {'id': current_user['id']},
            {'$set': update_data}
        )
    
    updated_user = await db.users.find_one({'id': current_user['id']}, {'_id': 0, 'password_hash': 0})
    return updated_user

# ==================== Chat Routes ====================

@api_router.get("/chats")
async def get_chats(current_user: dict = Depends(get_current_user)):
    chats = await db.chats.find(
        {'participant_ids': current_user['id']},
        {'_id': 0}
    ).to_list(1000)
    
    # Optimize: Batch fetch all unique user IDs in one query (fixes N+1 problem)
    user_ids = set()
    for chat in chats:
        user_ids.update(chat['participant_ids'])
    
    # Single query to fetch all users
    users = await db.users.find(
        {'id': {'$in': list(user_ids)}},
        {'_id': 0, 'password_hash': 0}
    ).to_list(1000)
    
    # Create user lookup dictionary
    user_map = {u['id']: u for u in users}
    
    # Map users to chats
    for chat in chats:
        if chat.get('type') == 'direct':
            other_user_id = [uid for uid in chat['participant_ids'] if uid != current_user['id']][0]
            if other_user_id in user_map:
                chat['other_user'] = user_map[other_user_id]
        else:
            # For groups, get all participants
            chat['participants'] = [user_map[uid] for uid in chat['participant_ids'] if uid in user_map]
    
    # Sort by last message time
    def get_sort_key(chat):
        last_msg_time = chat.get('last_message_time')
        created_at = chat.get('created_at')
        if last_msg_time:
            return last_msg_time
        elif created_at:
            return created_at
        else:
            return ''
    
    chats.sort(key=get_sort_key, reverse=True)
    
    return chats

@api_router.post("/chats")
async def create_chat(chat_input: ChatCreate, current_user: dict = Depends(get_current_user)):
    # Add current user to participants if not already
    if current_user['id'] not in chat_input.participant_ids:
        chat_input.participant_ids.append(current_user['id'])
    
    # For direct chats, check if chat already exists
    if chat_input.type == 'direct' and len(chat_input.participant_ids) == 2:
        existing_chat = await db.chats.find_one({
            'type': 'direct',
            'participant_ids': {'$all': chat_input.participant_ids}
        }, {'_id': 0})
        if existing_chat:
            return existing_chat
    
    # Create new chat
    chat_dict = chat_input.model_dump()
    chat_obj = Chat(**chat_dict)
    doc = chat_obj.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    if doc.get('last_message_time'):
        doc['last_message_time'] = doc['last_message_time'].isoformat()
    
    await db.chats.insert_one(doc)
    
    return chat_obj.model_dump()

@api_router.get("/chats/{chat_id}/messages")
async def get_messages(chat_id: str, limit: int = 50, before: Optional[str] = None,
                      current_user: dict = Depends(get_current_user)):
    # Verify user is participant
    chat = await db.chats.find_one({'id': chat_id})
    if not chat or current_user['id'] not in chat['participant_ids']:
        raise HTTPException(status_code=403, detail="Access denied")
    
    query = {'chat_id': chat_id}
    if before:
        query['timestamp'] = {'$lt': before}
    
    messages = await db.messages.find(query, {'_id': 0}).sort('timestamp', -1).limit(limit).to_list(limit)
    messages.reverse()
    
    return messages

# ==================== Message Routes ====================

@api_router.post("/messages")
async def send_message(message_input: MessageCreate, current_user: dict = Depends(get_current_user)):
    # Verify chat exists and user is participant
    chat = await db.chats.find_one({'id': message_input.chat_id})
    if not chat or current_user['id'] not in chat['participant_ids']:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Create message
    message_dict = message_input.model_dump()
    message_dict['sender_id'] = current_user['id']
    message_dict['sender_name'] = current_user['name']
    message_dict['sender_avatar'] = current_user.get('avatar_url')
    
    message_obj = Message(**message_dict)
    doc = message_obj.model_dump()
    doc['timestamp'] = doc['timestamp'].isoformat()
    
    await db.messages.insert_one(doc)
    
    # Update chat's last message
    await db.chats.update_one(
        {'id': message_input.chat_id},
        {'$set': {
            'last_message': message_input.content[:100],
            'last_message_time': doc['timestamp']
        }}
    )
    
    return message_obj.model_dump()

@api_router.put("/messages/status")
async def update_message_status(status_update: MessageStatusUpdate, 
                               current_user: dict = Depends(get_current_user)):
    # Update message status
    result = await db.messages.update_many(
        {'id': {'$in': status_update.message_ids}},
        {'$set': {'status': status_update.status},
         '$addToSet': {'read_by': current_user['id']}}
    )
    
    return {'updated': result.modified_count}

# ==================== Upload Routes ====================

@api_router.post("/upload")
async def upload_file(file: UploadFile = File(...), current_user: dict = Depends(get_current_user)):
    try:
        # Generate unique filename
        file_extension = Path(file.filename).suffix
        unique_filename = f"{uuid.uuid4()}{file_extension}"
        file_path = UPLOAD_DIR / unique_filename
        
        # Save file
        async with aiofiles.open(file_path, 'wb') as f:
            content = await file.read()
            await f.write(content)
        
        # Return file URL (in production, this would be a CDN URL)
        file_url = f"/uploads/{unique_filename}"
        
        return {
            'url': file_url,
            'filename': file.filename,
            'type': file.content_type
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ==================== Polling Routes ====================

@api_router.get("/chats/{chat_id}/poll")
async def poll_new_messages(chat_id: str, after: Optional[str] = None,
                           current_user: dict = Depends(get_current_user)):
    """Poll for new messages after a specific timestamp"""
    # Verify user is participant
    chat = await db.chats.find_one({'id': chat_id})
    if not chat or current_user['id'] not in chat['participant_ids']:
        raise HTTPException(status_code=403, detail="Access denied")
    
    query = {'chat_id': chat_id}
    if after:
        query['timestamp'] = {'$gt': after}
    
    messages = await db.messages.find(query, {'_id': 0}).sort('timestamp', 1).to_list(100)
    
    return messages

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded files
from fastapi.staticfiles import StaticFiles
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()