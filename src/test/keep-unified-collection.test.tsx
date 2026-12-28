import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { VAULT_PATH } from "@/lib/keep-vault";

const session={access_token:"test-access",refresh_token:"test-refresh",user:{id:"test-owner",email:"test@example.invalid"}};
const received={id:"received-1",savedAt:"2026-12-26T12:00:00Z",recipientName:"Alex",senderName:"Fictional sender",occasion:"Gratitude"};
const given={id:"given-1",owner_id:"test-owner",recipient_name:"Fictional friend",occasion:"Birthday",status:"draft",created_at:"2026-12-23T12:00:00Z",published_at:null};

beforeEach(()=>{
 localStorage.setItem("keep-app-session",JSON.stringify(session));
 window.history.replaceState(null,"","/my-keeps#received");
 vi.spyOn(globalThis,"fetch").mockImplementation(async(input,init)=>{
   const url=String(input);
   if(url.includes("/rest/v1/keeps?")&&url.includes("owner_id=eq.test-owner"))return new Response(JSON.stringify([given]),{status:200});
   if(url.includes("/functions/v1/keep-vault")&&JSON.parse(String(init?.body)).action==="list")return new Response(JSON.stringify({items:[received],nextOffset:null}),{status:200});
   return new Response("[]",{status:200});
 });
});
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear();sessionStorage.clear();window.history.replaceState(null,"","/");});

describe("unified My Keeps",()=>{
 it("switches gifts and creations in one signed-in library with original permissions",async()=>{
   const router=createRouter({routeTree,isServer:false,context:{queryClient:new QueryClient()},history:createMemoryHistory({initialEntries:["/my-keeps#received"]})});
   await router.load();
   render(<RouterProvider router={router}/>,{container:document});
   expect(VAULT_PATH).toBe("/my-keeps#received");
   expect(await screen.findByText("From Fictional sender")).toBeInTheDocument();
   const receivedTab=screen.getByRole("button",{name:/Keeps received/});
   const givenTab=screen.getByRole("button",{name:/Keeps given/});
   expect(receivedTab).toHaveAttribute("aria-pressed","true");
   expect(screen.queryByText("Fictional friend")).not.toBeInTheDocument();
   expect(screen.getByRole("button",{name:"Experience Keep"})).toBeInTheDocument();
   expect(screen.getByRole("button",{name:"Share for 10 minutes"})).toBeInTheDocument();
   expect(screen.getByRole("link",{name:"Buy a new Keep"})).toHaveAttribute("href","/shop");
   fireEvent.click(screen.getByRole("button",{name:/Keeps given/}));
   expect(await screen.findByText("Fictional friend")).toBeInTheDocument();
   expect(givenTab).toHaveAttribute("aria-pressed","true");
   expect(screen.queryByText("From Fictional sender")).not.toBeInTheDocument();
   expect(screen.queryByRole("button",{name:"Share for 10 minutes"})).not.toBeInTheDocument();
   fireEvent.click(receivedTab);
   await waitFor(()=>expect(screen.getByText("From Fictional sender")).toBeInTheDocument());
   fireEvent.click(screen.getByRole("button",{name:"Open navigation menu"}));
   const menu=within(screen.getByRole("dialog",{name:"Keep app navigation"}));
   expect(menu.getByRole("link",{name:"See all my Keeps"})).toHaveAttribute("href","/my-keeps");
   expect(menu.queryByText("My private vault")).not.toBeInTheDocument();
 });
});
