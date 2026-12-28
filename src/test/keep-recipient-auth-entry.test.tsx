import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { routeTree } from "@/routeTree.gen";
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();window.history.replaceState(null,"","/");});
it("removes the app navigation from the signed-out recipient account entry and signup only",async()=>{
 localStorage.clear();
 window.history.replaceState(null,"","/app?next=vault");
 const router=createRouter({routeTree,isServer:false,context:{queryClient:new QueryClient()},history:createMemoryHistory({initialEntries:["/app?next=vault"]})});
 await router.load();
 render(<RouterProvider router={router}/>,{container:document});
 expect(await screen.findByRole("heading",{name:"Welcome to Keep."})).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Open navigation menu"})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Create an account"}));
 expect(screen.getByRole("heading",{name:"Create your account."})).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Open navigation menu"})).not.toBeInTheDocument();
});
