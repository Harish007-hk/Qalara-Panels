import GoogleProvider from "next-auth/providers/google";
import {getServerSession} from "next-auth/next";
import {pool,ensureSchema} from "./db";
export const authOptions={
 providers:[GoogleProvider({clientId:process.env.GOOGLE_CLIENT_ID||"",clientSecret:process.env.GOOGLE_CLIENT_SECRET||""})],
 session:{strategy:"jwt"},
 pages:{signIn:"/"},
 callbacks:{
  async signIn({user,profile}){
   if(!user?.email||profile?.email_verified!==true)return false;
   const email=user.email.toLowerCase();
   const domain=(process.env.GOOGLE_ALLOWED_DOMAIN||"qalara.com").toLowerCase();
   if(!email.endsWith("@"+domain))return false;
   await ensureSchema();
   const q=await pool.query("SELECT active FROM app_users WHERE email=$1",[email]);
   return q.rows[0]?.active===true;
  },
  async jwt({token}){return token;},
  async session({session,token}){session.user.email=String(token.email||"").toLowerCase();return session;}
 }
};
export async function requireUser(req,res){
 const session=await getServerSession(req,res,authOptions);
 if(!session?.user?.email)return null;
 await ensureSchema();
 const q=await pool.query("SELECT email,role,active FROM app_users WHERE email=$1",[session.user.email]);
 return q.rows[0]?.active?q.rows[0]:null;
}
